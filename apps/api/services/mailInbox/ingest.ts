/**
 * The decision for one fetched mail, per recipient: drop it, record it as
 * rejected (sender and reason only) or accept it with text and files.
 * No address, subject or id of a person may reach a log line.
 */
import { randomUUID } from 'node:crypto';

import { type MailInboxRejectReason, type MailInboxStatus } from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { hasEarlyAccess } from '../earlyAccess/earlyAccess.js';
import { createNotification } from '../notifications/NotificationService.js';

import { ownerOfAddress } from './addresses.js';
import { judgeAuthenticity, type Authenticity } from './authenticity.js';
import { type MailInboxConfig } from './config.js';
import { recipientsFromEnvelope } from './envelope.js';
import { headerBlock } from './headerBlock.js';
import { deleteMessageFiles, newRawFileName, storeAttachment, storeRaw } from './mailFiles.js';
import { mailNotificationKey } from './mailTrash.js';
import { MAX_MAIL_BYTES, parseMail, type ParsedMail } from './parseMail.js';
import { isConfirmedSender } from './senders.js';

const log = createLogger('mailInbox');

const MAX_ACCEPTED_PER_DAY = 50;
/** Beyond this nothing is stored: strangers must not be able to fill a person's list. */
const MAX_REJECTED_PER_DAY = 50;
/** Counted apart, so that forged mails cannot hide the row that offers to confirm a sender. */
const UNVERIFIED_REASONS: MailInboxRejectReason[] = ['not_authentic', 'too_large'];
const VERIFIED_REASONS: MailInboxRejectReason[] = [
  'sender_unconfirmed',
  'quota',
  'processing_failed',
];
const MAX_FROM_LENGTH = 320;
/** The title goes into a push message, which has a size limit. */
const MAX_TITLE_SUBJECT = 200;

interface Recipient {
  userId: string;
  address: string;
}

/** What is judged once for all recipients. */
interface Verdict {
  tooLarge: boolean;
  /** False for a mail that is too large: it was not checked. */
  authentic: boolean;
  /** Which check refused it, a fixed word for the log. */
  why: Extract<Authenticity, { authentic: false }>['why'] | null;
  /** Only with a passing DMARC verdict: the own DKIM check may pass on a later run. */
  dkimUndecided: boolean;
  spamSuspect: boolean;
  /** The mailbox will not keep the mail for another run. */
  lastTry: boolean;
}

async function recipientsWithAccess(raw: Buffer, domain: string): Promise<Recipient[]> {
  const found: Recipient[] = [];
  for (const address of recipientsFromEnvelope(headerBlock(raw).toString('utf-8'), domain)) {
    const userId = await ownerOfAddress(address);
    if (userId && (await hasEarlyAccess(userId, 'mail-eingang'))) found.push({ userId, address });
  }
  return found;
}

/** Rows of this status (and of these reasons) since midnight in Berlin. */
async function countToday(
  userId: string,
  status: MailInboxStatus,
  reasons: MailInboxRejectReason[] | null = null
): Promise<number> {
  const row = await getPostgresInstance().queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM mail_inbox_messages
      WHERE user_id = $1 AND status = $2 AND deleted_at IS NULL
        AND ($3::text[] IS NULL OR reject_reason = ANY($3::text[]))
        AND received_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Berlin')
                           AT TIME ZONE 'Europe/Berlin'`,
    [userId, status, reasons]
  );
  return row?.n ?? 0;
}

/** `null` accepts the mail. The order of the checks decides which reason is shown. */
async function rejectionFor(
  userId: string,
  fromAddress: string,
  verdict: Verdict
): Promise<MailInboxRejectReason | null> {
  if (verdict.tooLarge) return 'too_large';
  if (!verdict.authentic) {
    // The DNS of the sender's own domain did not answer: keep the mail for the next run,
    // up to the last try. Only for a confirmed sender, strangers get no retry.
    if (
      verdict.dkimUndecided &&
      !verdict.lastTry &&
      (await isConfirmedSender(userId, fromAddress))
    ) {
      const error = new Error('DKIM check undecided, the mail is kept');
      error.name = 'DkimUndecidedError';
      throw error;
    }
    return 'not_authentic';
  }
  if (!(await isConfirmedSender(userId, fromAddress))) return 'sender_unconfirmed';
  if ((await countToday(userId, 'accepted')) >= MAX_ACCEPTED_PER_DAY) return 'quota';
  return null;
}

/**
 * Writes the row and, for an accepted mail, its files. `null` if the person
 * already has this mail, trashed ones included: then nothing is written.
 * A slug collision (unique violation) is not handled: nothing is written yet,
 * and the next fetch of the mail draws a new suffix.
 */
async function storeMessage(
  raw: Buffer,
  mail: ParsedMail,
  recipient: Recipient,
  verdict: Verdict,
  reason: MailInboxRejectReason | null,
  slugSuffix: string
): Promise<string | null> {
  const accepted = reason === null;
  const rawFile = accepted ? newRawFileName() : null;
  const attachments = accepted
    ? mail.attachments.map((attachment) => ({ ...attachment, id: randomUUID() }))
    : [];

  try {
    return await getPostgresInstance().transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO mail_inbox_messages
           (user_id, slug_suffix, message_key, status, reject_reason, authentic, spam_suspect,
            from_address, to_address, subject, sent_at, body_text, raw_file)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (user_id, message_key) DO NOTHING
         RETURNING id`,
        [
          recipient.userId,
          slugSuffix,
          mail.messageKey,
          accepted ? 'accepted' : 'rejected',
          reason,
          verdict.authentic,
          verdict.spamSuspect,
          mail.fromAddress.slice(0, MAX_FROM_LENGTH),
          recipient.address,
          accepted ? mail.subject : null,
          accepted ? mail.sentAt : null,
          accepted ? mail.text : '',
          rawFile,
        ]
      );
      const id = inserted.rows[0]?.id;
      if (!id) return null;

      // Files before the commit: a committed row never lacks its files.
      if (rawFile) await storeRaw(rawFile, raw);
      for (const attachment of attachments) {
        await storeAttachment(attachment.id, attachment.content);
        await client.query(
          `INSERT INTO mail_inbox_attachments (id, message_id, name, mime_type, size_bytes)
           VALUES ($1, $2, $3, $4, $5)`,
          [attachment.id, id, attachment.name, attachment.mimeType, attachment.content.length]
        );
      }
      return id;
    });
  } catch (error) {
    const attachmentIds = attachments.map((attachment) => attachment.id);
    if (rawFile) await discardUncommitted(rawFile, attachmentIds);
    throw error;
  }
}

/**
 * Removes the files of a failed transaction. A connection lost during COMMIT also fails
 * it, although the row may be there: the files go only if the database says it is not.
 */
async function discardUncommitted(rawFile: string, attachmentIds: string[]): Promise<void> {
  try {
    // Trashed rows count too: their files stay until the purge. The clause that matches
    // every row is there because the trash guard wants the state named in the statement.
    const row = await getPostgresInstance().queryOne(
      `SELECT 1 FROM mail_inbox_messages
        WHERE raw_file = $1 AND (deleted_at IS NULL OR deleted_at IS NOT NULL)`,
      [rawFile]
    );
    if (!row) await deleteMessageFiles(rawFile, attachmentIds);
  } catch (cleanupError) {
    log.error('[mailInbox] removing the files of a failed mail failed', {
      errorCode: (cleanupError as { code?: unknown }).code ?? null,
    });
  }
}

/** The mail is stored: a failing message about it must not fail the mail. */
async function notify(userId: string, id: string, subject: string | null, slugSuffix: string) {
  const short = subject ? Array.from(subject).slice(0, MAX_TITLE_SUBJECT).join('') : null;
  try {
    await createNotification({
      userId,
      type: 'mail_inbox_message',
      title: short ? `Neue Mail: ${short}` : 'Neue Mail ohne Betreff',
      actionUrl: `/mail-eingang/${slugSuffix}`,
      groupKey: mailNotificationKey(id),
    });
  } catch (error) {
    // Name only: the message of a database error may quote the title.
    log.error('[mailInbox] notifying about a new mail failed', {
      errorName: error instanceof Error ? error.name : typeof error,
    });
  }
}

async function deliver(
  raw: Buffer,
  mail: ParsedMail,
  recipient: Recipient,
  verdict: Verdict
): Promise<void> {
  const { userId } = recipient;
  const reason = await rejectionFor(userId, mail.fromAddress, verdict);
  // `why` shows, for one, that the authserv-id of our mail server changed.
  const logged = reason === 'not_authentic' && verdict.why ? `${reason} (${verdict.why})` : reason;
  if (reason) {
    const group = UNVERIFIED_REASONS.includes(reason) ? UNVERIFIED_REASONS : VERIFIED_REASONS;
    if ((await countToday(userId, 'rejected', group)) >= MAX_REJECTED_PER_DAY) {
      log.info(`[mailInbox] mail rejected and not recorded: ${logged}`);
      return;
    }
  }

  const slugSuffix = generateSlugSuffix();
  let id: string | null;
  try {
    id = await storeMessage(raw, mail, recipient, verdict, reason, slugSuffix);
  } catch (error) {
    if (reason || !verdict.lastTry) throw error;
    // The mail is about to go: without a row the person would never hear of it.
    await storeMessage(raw, mail, recipient, verdict, 'processing_failed', generateSlugSuffix());
    log.error('[mailInbox] mail given up after the last try', {
      errorName: error instanceof Error ? error.name : typeof error,
      errorCode: (error as { code?: unknown } | null)?.code ?? null,
    });
    return;
  }
  if (!id) return;
  if (reason) log.info(`[mailInbox] mail rejected: ${logged}`);
  else await notify(userId, id, mail.subject, slugSuffix);
}

/**
 * Handles a fetched mail for all its recipients. Throws on a database or disk
 * error and on an undecided DKIM check of a confirmed sender; the mail then stays
 * in the mailbox, and the next run finds the recipients already served as duplicates.
 * With `lastTry` both end in a rejected row; only a failure to store that one throws.
 */
export async function ingestRawMail(
  raw: Buffer,
  opts: { spamFolder: boolean; config: MailInboxConfig; lastTry: boolean }
): Promise<void> {
  // First, so that a mail to unknown names costs no parsing and no DNS lookups.
  const recipients = await recipientsWithAccess(raw, opts.config.domain);
  if (recipients.length === 0) return;

  const mail = await parseMail(raw);
  // Out-of-office notes, bounces and lists are dropped without a trace.
  if (mail.autoSubmitted) return;

  const tooLarge = raw.length > MAX_MAIL_BYTES;
  const result = tooLarge
    ? null
    : judgeAuthenticity({
        authResultsHeaders: mail.authResultsHeaders,
        authservId: opts.config.authservId,
        fromDomain: mail.fromDomain,
        dkim: mail.dkim,
      });
  const why = result && !result.authentic ? result.why : null;
  const verdict: Verdict = {
    tooLarge,
    authentic: result?.authentic ?? false,
    why,
    dkimUndecided: mail.dkimUndecided && why === 'dkim',
    spamSuspect: opts.spamFolder,
    lastTry: opts.lastTry,
  };

  const failures: unknown[] = [];
  for (const recipient of recipients) {
    try {
      await deliver(raw, mail, recipient, verdict);
    } catch (error) {
      failures.push(error);
    }
  }
  // A real error must not be counted as a mail that only waits for DNS.
  const error = failures.find((f) => (f as Error).name !== 'DkimUndecidedError') ?? failures[0];
  if (error) throw error;
}
