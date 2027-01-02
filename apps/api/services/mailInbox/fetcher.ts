/**
 * Fetches the shared mailbox over IMAP and hands each mail to `ingestRawMail`.
 * A mail leaves the mailbox once it is handled. After seven days it is handled for
 * the last time, which records a rejection instead of a retry. Only counts
 * and error names reach a log: server replies and database errors can quote a
 * mail, an address or the password.
 */
import { ImapFlow } from 'imapflow';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';

import { mailInboxConfig, type MailInboxConfig } from './config.js';
import { ingestRawMail } from './ingest.js';

const log = createLogger('mailInbox');

const FOLDERS = [
  { path: 'INBOX', spamFolder: false },
  { path: 'INBOX.spambucket', spamFolder: true },
];
const DAY_MS = 24 * 60 * 60 * 1000;
/** From this age on a mail is not kept for another try: its recipients get a row now. */
const LAST_TRY_AGE_MS = 7 * DAY_MS;
/** A day of last tries failed too, so not even a rejection could be stored. */
const MAX_MAIL_AGE_MS = 8 * DAY_MS;

export interface MailboxClient {
  list(folder: string): Promise<{ uid: number; size: number; internalDate: Date }[]>;
  fetchRaw(folder: string, uid: number): Promise<Buffer>;
  /** Marks the mail \Deleted and expunges this one only. */
  remove(folder: string, uid: number): Promise<void>;
  close(): Promise<void>;
}

/** The mailbox cannot be used: every further call would fail too, so the run ends. */
export class MailboxGoneError extends Error {
  override name = 'MailboxGoneError';

  constructor(
    readonly step = 'the connection',
    readonly code: unknown = null
  ) {
    super(`${step} failed`);
  }
}

interface Counts {
  fetched: number;
  removed: number;
  /** Removed without a row for anybody, which is reported. */
  expired: number;
  failed: number;
  /** Kept because the DNS of the sender's domain did not answer: expected now and then. */
  undecided: number;
}

const nameAndCode = (error: unknown) => ({
  errorName: error instanceof Error ? error.name : typeof error,
  errorCode: (error as { code?: unknown } | null)?.code ?? null,
});

/** A new error with a fixed text: the original never reaches the log or Sentry. */
function report(step: string, error: unknown): void {
  const { errorName, errorCode } = nameAndCode(error);
  const code = typeof errorCode === 'string' ? `, ${errorCode}` : '';
  reportBackgroundError(new Error(`mail inbox ${step} failed (${errorName}${code})`), {
    job: 'mail-inbox-fetch',
  });
}

async function dropExpired(
  client: MailboxClient,
  folder: string,
  uid: number,
  counts: Counts
): Promise<void> {
  try {
    await client.remove(folder, uid);
    counts.expired++;
  } catch (error) {
    if (error instanceof MailboxGoneError) throw error;
    counts.failed++;
    report('removing an expired mail', error);
  }
}

async function fetchFolder(
  client: MailboxClient,
  folder: (typeof FOLDERS)[number],
  config: MailInboxConfig,
  counts: Counts
): Promise<void> {
  let mails: Awaited<ReturnType<MailboxClient['list']>>;
  try {
    mails = await client.list(folder.path);
  } catch (error) {
    if (error instanceof MailboxGoneError) throw error;
    // The spam folder appears with the first spam; INBOX has to be there.
    const missing = (error as { mailboxMissing?: unknown }).mailboxMissing === true;
    if (folder.spamFolder && missing) return;
    counts.failed++;
    report('listing a folder', error);
    return;
  }

  // One at a time: only one raw mail is held in memory.
  for (const { uid, internalDate } of mails) {
    const age = Date.now() - internalDate.getTime();
    try {
      const raw = await client.fetchRaw(folder.path, uid);
      counts.fetched++;
      await ingestRawMail(raw, {
        spamFolder: folder.spamFolder,
        config,
        lastTry: age > LAST_TRY_AGE_MS,
      });
      await client.remove(folder.path, uid);
      counts.removed++;
    } catch (error) {
      if (error instanceof MailboxGoneError) throw error;
      // The mail stays; the next run tries it again.
      if (error instanceof Error && error.name === 'DkimUndecidedError') {
        counts.undecided++;
      } else {
        counts.failed++;
        report('handling a mail', error);
      }
      if (age > MAX_MAIL_AGE_MS) await dropExpired(client, folder.path, uid, counts);
    }
  }
}

/** One pass over the mailbox and the cleanup of old rejections. Never rejects. */
export async function runFetch(client: MailboxClient, config: MailInboxConfig): Promise<void> {
  const counts: Counts = { fetched: 0, removed: 0, expired: 0, failed: 0, undecided: 0 };
  try {
    for (const folder of FOLDERS) await fetchFolder(client, folder, config, counts);
  } catch (error) {
    counts.failed++;
    report(error instanceof MailboxGoneError ? error.step : 'the run', error);
  }
  try {
    await getPostgresInstance().query(
      `DELETE FROM mail_inbox_messages
        WHERE status = 'rejected' AND deleted_at IS NULL
          AND received_at < now() - interval '30 days'`
    );
  } catch (error) {
    report('removing old rejections', error);
  }
  if (Object.values(counts).some((n) => n > 0)) log.info('[mailInbox] fetch run', counts);
}

/** Connects with the first call; one instance serves one run. */
export function createImapClient(config: MailInboxConfig): MailboxClient {
  const imap = new ImapFlow({
    host: config.imapHost,
    port: 993,
    secure: true,
    auth: { user: config.imapUser, pass: config.imapPassword },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 60_000,
  });
  // Without a listener an 'error' event ends the process.
  imap.on('error', (error) => log.warn('[mailInbox] imap connection error', nameAndCode(error)));
  let connected: Promise<void> | null = null;

  async function connect(): Promise<void> {
    try {
      await imap.connect();
    } catch (error) {
      const refused = (error as { authenticationFailed?: unknown }).authenticationFailed === true;
      throw new MailboxGoneError(
        refused ? 'the login' : 'the connection',
        nameAndCode(error).errorCode
      );
    }
    // Without UIDPLUS imapflow runs a plain EXPUNGE, which removes every \Deleted mail:
    // no mail could be removed safely, so none is fetched.
    if (!imap.capabilities.has('UIDPLUS')) throw new MailboxGoneError('the UIDPLUS check');
  }

  async function inFolder<T>(folder: string, run: () => Promise<T>): Promise<T> {
    try {
      await (connected ??= connect());
      const lock = await imap.getMailboxLock(folder);
      try {
        return await run();
      } finally {
        lock.release();
      }
    } catch (error) {
      if (error instanceof MailboxGoneError || imap.usable) throw error;
      throw new MailboxGoneError('the connection', nameAndCode(error).errorCode);
    }
  }

  return {
    list: (folder) =>
      inFolder(folder, async () => {
        // Some servers answer a fetch in an empty folder with BAD.
        if (imap.mailbox && imap.mailbox.exists === 0) return [];
        const mails = await imap.fetchAll(
          '1:*',
          { uid: true, size: true, internalDate: true },
          { uid: true }
        );
        return mails.map(({ uid, size, internalDate }) => ({
          uid,
          size: size ?? 0,
          // No date from the server: handle the mail rather than expire it.
          internalDate: new Date(internalDate ?? Date.now()),
        }));
      }),
    fetchRaw: (folder, uid) =>
      inFolder(folder, async () => {
        const mail = await imap.fetchOne(String(uid), { source: true }, { uid: true });
        if (!mail || !mail.source) throw new Error('IMAP fetch returned no mail');
        return mail.source;
      }),
    remove: (folder, uid) =>
      inFolder(folder, async () => {
        if (!(await imap.messageDelete(String(uid), { uid: true }))) {
          throw new Error('IMAP delete failed');
        }
      }),
    close: async () => {
      if (!imap.usable) return imap.close();
      try {
        await imap.logout();
      } catch {
        imap.close();
      }
    },
  };
}

const worker = createIntervalWorker({
  name: 'MailInboxFetch',
  intervalMs: 60_000,
  initialDelayMs: 30_000,
  tick: async () => {
    const config = mailInboxConfig();
    if (!config) return;
    const client = createImapClient(config);
    try {
      await runFetch(client, config);
    } finally {
      await client.close();
    }
  },
});

export function startMailInboxFetch(): void {
  if (mailInboxConfig()) worker.start();
}
