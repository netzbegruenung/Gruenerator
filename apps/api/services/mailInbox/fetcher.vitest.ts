import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createImapClient,
  MailboxGoneError,
  runFetch,
  startMailInboxFetch,
  type MailboxClient,
} from './fetcher.js';

const ingestRawMail = vi.hoisted(() => vi.fn());
vi.mock('./ingest.js', () => ({ ingestRawMail }));

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => log }));

const query = vi.hoisted(() => vi.fn());
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const reportBackgroundError = vi.hoisted(() => vi.fn());
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError }));

const mailInboxConfig = vi.hoisted(() => vi.fn());
vi.mock('./config.js', () => ({ mailInboxConfig }));

const worker = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('../../utils/intervalWorker.js', () => ({ createIntervalWorker: () => worker }));

const release = vi.hoisted(() => vi.fn());
const imap = vi.hoisted(() => ({
  usable: true,
  mailbox: { exists: 1 },
  fetchAll: vi.fn(),
  capabilities: new Map<string, boolean>(),
  on: vi.fn(),
  connect: vi.fn(async () => {}),
  getMailboxLock: vi.fn(async () => ({ release })),
  messageDelete: vi.fn(async () => true),
}));
vi.mock('imapflow', () => ({
  ImapFlow: vi.fn(function () {
    return imap;
  }),
}));

const config = {
  domain: 'mail.example.org',
  imapHost: 'imap.example.org',
  imapUser: 'u',
  imapPassword: 'p',
  authservId: 'mx.example.net',
};

const DAY = 24 * 60 * 60 * 1000;

interface FakeMail {
  uid: number;
  ageDays?: number;
}

/** A mailbox in memory. A folder that is not given does not exist. */
function mailbox(folders: Record<string, FakeMail[]>) {
  const removed: string[] = [];
  const client = {
    list: vi.fn(async (folder: string) => {
      const mails = folders[folder];
      if (!mails) throw Object.assign(new Error('no such folder'), { mailboxMissing: true });
      return mails.map(({ uid, ageDays = 0 }) => ({
        uid,
        size: 1,
        internalDate: new Date(Date.now() - ageDays * DAY),
      }));
    }),
    fetchRaw: vi.fn(async (folder: string, uid: number) => Buffer.from(`${folder}:${uid}`)),
    remove: vi.fn(async (folder: string, uid: number) => {
      removed.push(`${folder}:${uid}`);
    }),
    close: vi.fn(async () => {}),
  } satisfies MailboxClient;
  return { client, removed };
}

const ingested = () => ingestRawMail.mock.calls.map(([raw]) => (raw as Buffer).toString());
const reported = () => reportBackgroundError.mock.calls.map(([error]) => (error as Error).message);

beforeEach(() => {
  vi.clearAllMocks();
  ingestRawMail.mockResolvedValue(undefined);
  query.mockResolvedValue([]);
  imap.usable = true;
  imap.mailbox = { exists: 1 };
  imap.capabilities.clear();
  imap.capabilities.set('UIDPLUS', true);
});

describe('runFetch', () => {
  it('keeps a mail that failed and removes the next one', async () => {
    const { client, removed } = mailbox({ INBOX: [{ uid: 1 }, { uid: 2 }] });
    ingestRawMail.mockRejectedValueOnce(new Error('database down'));

    await runFetch(client, config);

    expect(removed).toEqual(['INBOX:2']);
    expect(reported()).toHaveLength(1);
  });

  it('counts an undecided DKIM check without reporting it', async () => {
    const { client, removed } = mailbox({ INBOX: [{ uid: 1 }] });
    ingestRawMail.mockRejectedValueOnce(
      Object.assign(new Error('kept'), { name: 'DkimUndecidedError' })
    );

    await runFetch(client, config);

    expect(removed).toEqual([]);
    expect(reportBackgroundError).not.toHaveBeenCalled();
    expect(log.info).toHaveBeenCalledWith(
      '[mailInbox] fetch run',
      expect.objectContaining({ undecided: 1, failed: 0 })
    );
  });

  it('handles a mail older than seven days for the last time, in both folders', async () => {
    const { client, removed } = mailbox({
      INBOX: [
        { uid: 1, ageDays: 6.9 },
        { uid: 2, ageDays: 7.1 },
      ],
      'INBOX.spambucket': [{ uid: 3, ageDays: 30 }],
    });

    await runFetch(client, config);

    expect(ingestRawMail.mock.calls.map(([, opts]) => opts.lastTry)).toEqual([false, true, true]);
    expect(removed).toEqual(['INBOX:1', 'INBOX:2', 'INBOX.spambucket:3']);
  });

  it('gives a mail up, and reports it, only after a day of failed last tries', async () => {
    const { client, removed } = mailbox({
      INBOX: [
        { uid: 1, ageDays: 7.5 },
        { uid: 2, ageDays: 8.1 },
      ],
    });
    ingestRawMail.mockRejectedValue(new Error('database down'));

    await runFetch(client, config);

    expect(removed).toEqual(['INBOX:2']);
    expect(reported()).toHaveLength(2);
    expect(log.info).toHaveBeenCalledWith(
      '[mailInbox] fetch run',
      expect.objectContaining({ expired: 1, failed: 2 })
    );
  });

  it('marks a mail from the spam folder', async () => {
    const { client } = mailbox({ INBOX: [{ uid: 1 }], 'INBOX.spambucket': [{ uid: 2 }] });

    await runFetch(client, config);

    expect(ingestRawMail.mock.calls.map(([, opts]) => opts)).toEqual([
      { spamFolder: false, config, lastTry: false },
      { spamFolder: true, config, lastTry: false },
    ]);
  });

  it('accepts an empty inbox and a missing spam folder', async () => {
    const { client } = mailbox({ INBOX: [] });

    await runFetch(client, config);

    expect(reportBackgroundError).not.toHaveBeenCalled();
  });

  it('reports a missing inbox', async () => {
    const { client } = mailbox({ 'INBOX.spambucket': [{ uid: 2 }] });

    await runFetch(client, config);

    expect(reported()).toHaveLength(1);
    expect(ingested()).toEqual(['INBOX.spambucket:2']);
  });

  it('goes on when a handled mail cannot be removed', async () => {
    const { client, removed } = mailbox({ INBOX: [{ uid: 1 }, { uid: 2 }] });
    client.remove.mockRejectedValueOnce(new Error('IMAP delete failed'));

    await runFetch(client, config);

    expect(ingested()).toEqual(['INBOX:1', 'INBOX:2']);
    expect(removed).toEqual(['INBOX:2']);
    expect(reported()).toHaveLength(1);
  });

  it('ends the run when the connection is gone', async () => {
    const { client } = mailbox({ INBOX: [{ uid: 1 }, { uid: 2 }], 'INBOX.spambucket': [] });
    client.fetchRaw.mockRejectedValueOnce(new MailboxGoneError());

    await runFetch(client, config);

    expect(client.fetchRaw).toHaveBeenCalledTimes(1);
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(reported()).toHaveLength(1);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reports no database text', async () => {
    const { client } = mailbox({ INBOX: [{ uid: 1 }] });
    const pgError = Object.assign(new Error('value "erika@example.org" too long'), {
      code: '22001',
      detail: 'Key (from_address)=(erika@example.org)',
    });
    ingestRawMail.mockRejectedValue(pgError);
    query.mockRejectedValue(pgError);

    await runFetch(client, config);

    expect(reported()).toEqual([
      'mail inbox handling a mail failed (Error, 22001)',
      'mail inbox removing old rejections failed (Error, 22001)',
    ]);
    for (const [error] of reportBackgroundError.mock.calls) {
      expect(error).not.toHaveProperty('detail');
      expect(error).not.toHaveProperty('cause');
    }
  });

  it('deletes only old rejected rows, also after a failed mail', async () => {
    const { client } = mailbox({ INBOX: [{ uid: 1 }] });
    ingestRawMail.mockRejectedValue(new Error('disk full'));

    await runFetch(client, config);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain("status = 'rejected'");
    expect(sql).toContain("received_at < now() - interval '30 days'");
  });
});

describe('createImapClient', () => {
  it('ends the run with one report when the server lacks UIDPLUS', async () => {
    imap.capabilities.clear();

    await runFetch(createImapClient(config), config);

    expect(reported()).toEqual(['mail inbox the UIDPLUS check failed (MailboxGoneError)']);
    expect(imap.getMailboxLock).not.toHaveBeenCalled();
    expect(imap.fetchAll).not.toHaveBeenCalled();
    expect(ingestRawMail).not.toHaveBeenCalled();
  });

  it('deletes by UID and treats a refusal as an error', async () => {
    const client = createImapClient(config);

    await client.remove('INBOX', 7);
    expect(imap.messageDelete).toHaveBeenCalledWith('7', { uid: true });

    imap.messageDelete.mockResolvedValueOnce(false);
    await expect(client.remove('INBOX', 8)).rejects.toThrow('IMAP delete failed');
    expect(imap.connect).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('releases the lock after a failed command', async () => {
    imap.fetchAll.mockRejectedValueOnce(new Error('BAD'));

    await expect(createImapClient(config).list('INBOX')).rejects.toThrow('BAD');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('names a connection lost during a command', async () => {
    imap.fetchAll.mockImplementationOnce(async () => {
      imap.usable = false;
      throw new Error('socket closed');
    });

    await expect(createImapClient(config).list('INBOX')).rejects.toBeInstanceOf(MailboxGoneError);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ code: 'ECONNREFUSED' }, 'the connection failed (MailboxGoneError, ECONNREFUSED)'],
    [{ authenticationFailed: true }, 'the login failed (MailboxGoneError)'],
  ])('ends the run when connecting fails with %o', async (properties, expected) => {
    imap.connect.mockRejectedValueOnce(Object.assign(new Error('NO user u unknown'), properties));

    await runFetch(createImapClient(config), config);

    expect(reported()).toEqual([`mail inbox ${expected}`]);
    expect(imap.connect).toHaveBeenCalledTimes(1);
  });

  it('lists nothing in an empty folder without fetching', async () => {
    imap.mailbox = { exists: 0 };

    await expect(createImapClient(config).list('INBOX')).resolves.toEqual([]);
    expect(imap.fetchAll).not.toHaveBeenCalled();
  });

  it('treats a mail without a date as new', async () => {
    const before = Date.now();
    imap.fetchAll.mockResolvedValueOnce([
      { uid: 1, size: 5, internalDate: '2027-01-01T10:00:00.000Z' },
      { uid: 2 },
    ]);

    const [dated, undated] = await createImapClient(config).list('INBOX');

    expect(dated).toEqual({ uid: 1, size: 5, internalDate: new Date('2027-01-01T10:00:00.000Z') });
    expect(undated.size).toBe(0);
    expect(undated.internalDate.getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe('startMailInboxFetch', () => {
  it('starts no worker without config', () => {
    mailInboxConfig.mockReturnValue(null);
    startMailInboxFetch();
    expect(worker.start).not.toHaveBeenCalled();

    mailInboxConfig.mockReturnValue(config);
    startMailInboxFetch();
    expect(worker.start).toHaveBeenCalledTimes(1);
  });
});
