import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createImapClient, MailboxGoneError, runFetch, type MailboxClient } from './fetcher.js';

const ingestRawMail = vi.hoisted(() => vi.fn());
vi.mock('./ingest.js', () => ({ ingestRawMail }));

const query = vi.hoisted(() => vi.fn());
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const reportBackgroundError = vi.hoisted(() => vi.fn());
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError }));

const imap = vi.hoisted(() => ({
  usable: true,
  capabilities: new Map<string, boolean>(),
  on: vi.fn(),
  connect: vi.fn(async () => {}),
  getMailboxLock: vi.fn(async () => ({ release: vi.fn() })),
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
  imap.capabilities.clear();
});

describe('runFetch', () => {
  it('keeps a mail that failed and removes the next one', async () => {
    const { client, removed } = mailbox({ INBOX: [{ uid: 1 }, { uid: 2 }] });
    ingestRawMail.mockRejectedValueOnce(new Error('database down'));

    await runFetch(client, config);

    expect(removed).toEqual(['INBOX:2']);
    expect(reported()).toHaveLength(1);
  });

  it('removes a mail older than seven days without handling it, in both folders', async () => {
    const { client, removed } = mailbox({
      INBOX: [{ uid: 1, ageDays: 8 }],
      'INBOX.spambucket': [{ uid: 2, ageDays: 8 }],
    });

    await runFetch(client, config);

    expect(removed).toEqual(['INBOX:1', 'INBOX.spambucket:2']);
    expect(client.fetchRaw).not.toHaveBeenCalled();
    expect(ingestRawMail).not.toHaveBeenCalled();
  });

  it('marks a mail from the spam folder', async () => {
    const { client } = mailbox({ INBOX: [{ uid: 1 }], 'INBOX.spambucket': [{ uid: 2 }] });

    await runFetch(client, config);

    expect(ingestRawMail.mock.calls.map(([, opts]) => opts)).toEqual([
      { spamFolder: false, config },
      { spamFolder: true, config },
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
    client.fetchRaw.mockRejectedValueOnce(new MailboxGoneError('IMAP connection lost'));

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
  it('refuses to delete without UIDPLUS', async () => {
    const client = createImapClient(config);

    await expect(client.remove('INBOX', 7)).rejects.toThrow('UIDPLUS');
    expect(imap.messageDelete).not.toHaveBeenCalled();
  });

  it('deletes by UID with UIDPLUS and treats a refusal as an error', async () => {
    imap.capabilities.set('UIDPLUS', true);
    const client = createImapClient(config);

    await client.remove('INBOX', 7);
    expect(imap.messageDelete).toHaveBeenCalledWith('7', { uid: true });

    imap.messageDelete.mockResolvedValueOnce(false);
    await expect(client.remove('INBOX', 8)).rejects.toThrow('IMAP delete failed');
    expect(imap.connect).toHaveBeenCalledTimes(1);
  });

  it('names a lost connection', async () => {
    imap.usable = false;

    await expect(createImapClient(config).remove('INBOX', 7)).rejects.toBeInstanceOf(
      MailboxGoneError
    );
  });
});
