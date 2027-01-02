/**
 * The decision per mail against a real PostgreSQL and a temporary upload
 * directory, with the real early access service. Only DNS (the DKIM check) and
 * other systems are mocked; the verdict of our mail server is a header line.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (the CI job „Tests") and, like
 * `supportService.db.vitest.ts`, creates its own database.
 */
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

/** Set to fail the next transaction after its COMMIT went through. */
const connection = { lostAfterCommit: false };

const adapter = {
  get pool() {
    return pool;
  },
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
  transaction: async <T>(run: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const lost = connection.lostAfterCommit;
    connection.lostAfterCommit = false;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      if (lost) throw new Error('connection lost');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const tmpDir = vi.hoisted(() => ({ path: '' }));
vi.mock('../../config/uploadsRoot.js', async () => {
  const fs = await import('node:fs');
  const nodeOs = await import('node:os');
  const nodePath = await import('node:path');
  tmpDir.path = fs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'mail-ingest-'));
  return { uploadsPath: (...segments: string[]) => nodePath.join(tmpDir.path, ...segments) };
});

const config = vi.hoisted(() => ({
  domain: 'mail.example.org',
  imapHost: 'imap.example.org',
  imapUser: 'u',
  imapPassword: 'p',
  authservId: 'mx.example.net',
}));
vi.mock('./config.js', () => ({ mailInboxConfig: () => config }));

// DNS: every signature verifies for the domain of the From address.
const dkimVerify = vi.hoisted(() =>
  vi.fn(async (raw: Buffer) => {
    const from = /^From:.*<([^>]+)>/m.exec(raw.toString('utf-8'))?.[1] ?? '';
    return {
      results: [
        {
          signingDomain: from.slice(from.indexOf('@') + 1),
          signingHeaders: { keys: 'From: Subject' },
          status: { result: 'pass' },
        },
      ],
      fromFields: 1,
      headerFrom: [from],
    };
  })
);
vi.mock('mailauth/lib/dkim/verify', () => ({ dkimVerify }));

const createNotification = vi.hoisted(() => vi.fn(async (_p: Record<string, unknown>) => null));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification }));
vi.mock('../sites/userSiteTrash.js', () => ({ closeSiteRoomsOf: vi.fn() }));
vi.mock('../email/emailService.js', () => ({ sendMailInboxConfirmEmail: vi.fn() }));
vi.mock('../../utils/redis/index.js', () => ({ redisClient: {} }));

const { ensureAddress } = await import('./addresses.js');
const { ingestRawMail } = await import('./ingest.js');
const { MAIL_INBOX_DIR, attachmentPath } = await import('./mailFiles.js');
const { getOwnEarlyAccess, hasEarlyAccess, listFeatureStages, setFeatureStage } =
  await import('../earlyAccess/earlyAccess.js');

const SENDER = 'erika.beispiel@example.org';

interface MailOptions {
  to: string[];
  from?: string;
  messageId?: string;
  subject?: string | null;
  authentic?: boolean;
  headers?: string[];
  body?: string;
}

/** The two lines our mail server puts on top. */
const serverLines = (to: string[], from: string, authentic = true) => [
  `Envelope-to: ${to.join(', ')}`,
  ...(authentic
    ? [`Authentication-Results: ${config.authservId}; dmarc=pass header.from=${from.split('@')[1]}`]
    : []),
];

function mailTo({
  to,
  from = SENDER,
  messageId = randomUUID(),
  subject = 'Frage zum Radweg',
  authentic = true,
  headers = [],
  body = 'Wann kommt der Radweg?',
}: MailOptions): Buffer {
  return Buffer.from(
    [
      ...serverLines(to, from, authentic),
      `From: Erika Beispiel <${from}>`,
      `Message-ID: <${messageId}@example.org>`,
      ...(subject === null ? [] : [`Subject: ${subject}`]),
      ...headers,
      ...(headers.some((h) => h.startsWith('Content-Type'))
        ? []
        : ['Content-Type: text/plain; charset=utf-8']),
      '',
      body,
    ].join('\r\n')
  );
}

const withAttachment = (to: string[], name: string, messageId?: string) =>
  mailTo({
    to,
    ...(messageId && { messageId }),
    headers: ['Content-Type: multipart/mixed; boundary=b'],
    body: [
      '--b',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Siehe Anhang.',
      '--b',
      'Content-Type: text/plain',
      `Content-Disposition: attachment; filename="${name}"`,
      '',
      'Inhalt',
      '--b--',
    ].join('\r\n'),
  });

const fixture = async (file: string, to: string) =>
  Buffer.concat([
    Buffer.from(`${serverLines([to], SENDER).join('\r\n')}\r\n`),
    await readFile(new URL(`./__fixtures__/${file}`, import.meta.url)),
  ]);

const ingest = (raw: Buffer, spamFolder = false, lastTry = false) =>
  ingestRawMail(raw, { spamFolder, config, lastTry });

const rowsOf = async (userId: string) =>
  (await pool.query('SELECT * FROM mail_inbox_messages WHERE user_id = $1', [userId])).rows;

const files = () => readdir(MAIL_INBOX_DIR).catch(() => [] as string[]);

describe.skipIf(!url)('Mail-Eingang ingest', () => {
  const dbName = `mail_inbox_ingest_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  /** An instance admin by default: the gate lets nobody else in. */
  async function person({ isAdmin = true, sender = SENDER as string | null } = {}) {
    const id = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name, is_admin) VALUES ($1, $2, $3)', [
      id,
      'Anna Muster',
      isAdmin,
    ]);
    const address = await ensureAddress(id);
    if (sender) await confirm(id, sender);
    return { id, address };
  }

  const confirm = (userId: string, email: string) =>
    pool.query(
      'INSERT INTO mail_inbox_senders (user_id, email, confirmed_at) VALUES ($1, $2, now())',
      [userId, email]
    );

  /** `reason` makes the rows rejected ones. */
  const seed = (userId: string, reason: string | null, count: number, age = '0 days') =>
    pool.query(
      `INSERT INTO mail_inbox_messages
         (user_id, slug_suffix, message_key, status, reject_reason, from_address, to_address,
          received_at)
       SELECT $1::uuid, gen_random_uuid()::text, gen_random_uuid()::text, $2::text, $3::text,
              '', '', now() - $5::interval
         FROM generate_series(1, $4::int)`,
      [userId, reason ? 'rejected' : 'accepted', reason, count, age]
    );

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
    rmSync(tmpDir.path, { recursive: true, force: true });
  });

  beforeEach(async () => {
    // Cascades to addresses, senders, messages, attachments and grants.
    await pool.query('DELETE FROM profiles');
    await pool.query('DELETE FROM early_access_stages');
    rmSync(MAIL_INBOX_DIR, { recursive: true, force: true });
    createNotification.mockClear();
    dkimVerify.mockClear();
  });

  it('accepts a mail of a confirmed sender once, with text, raw file and notification', async () => {
    const { id, address } = await person();
    const raw = await fixture('apple-mail-forward.eml', address);
    await ingest(raw);
    await ingest(raw);

    const rows = await rowsOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'accepted',
      reject_reason: null,
      authentic: true,
      spam_suspect: false,
      from_address: SENDER,
      to_address: address,
      subject: 'Wtr: Einladung für Spätsommer',
    });
    expect(rows[0].body_text).toContain('Spätsommer');
    expect(await files()).toEqual([rows[0].raw_file]);
    expect(await readFile(path.join(MAIL_INBOX_DIR, rows[0].raw_file))).toEqual(raw);
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith({
      userId: id,
      type: 'mail_inbox_message',
      title: 'Neue Mail: Wtr: Einladung für Spätsommer',
      actionUrl: `/mail-eingang/${rows[0].slug_suffix}`,
      groupKey: `mail-inbox:${rows[0].id}`,
    });
  });

  it('stores attachments and marks mails from the spam folder', async () => {
    const { id, address } = await person();
    await ingest(withAttachment([address], 'plan.txt'), true);

    const [row] = await rowsOf(id);
    expect(row.spam_suspect).toBe(true);
    const { rows } = await pool.query('SELECT * FROM mail_inbox_attachments');
    expect(rows).toEqual([
      expect.objectContaining({ message_id: row.id, name: 'plan.txt', mime_type: 'text/plain' }),
    ]);
    const stored = await readFile(attachmentPath(rows[0].id), 'utf-8');
    expect(stored).toContain('Inhalt');
    expect(Number(rows[0].size_bytes)).toBe(Buffer.byteLength(stored));
    expect((await files()).sort()).toEqual([row.raw_file, rows[0].id].sort());
  });

  it('names a mail without subject', async () => {
    const { address } = await person();
    await ingest(mailTo({ to: [address], subject: null }));
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Neue Mail ohne Betreff' })
    );
  });

  it('decides per recipient and never shows one the address of another', async () => {
    const a = await person();
    const b = await person({ sender: null });
    await ingest(mailTo({ to: [a.address, b.address] }));

    expect(await rowsOf(a.id)).toMatchObject([{ status: 'accepted' }]);
    const [rejected] = await rowsOf(b.id);
    expect(rejected).toMatchObject({
      status: 'rejected',
      reject_reason: 'sender_unconfirmed',
      authentic: true,
      from_address: SENDER,
      to_address: b.address,
      subject: null,
      sent_at: null,
      body_text: '',
      raw_file: null,
    });
    expect(JSON.stringify(rejected)).not.toContain(a.address);
    expect(JSON.stringify(await rowsOf(a.id))).not.toContain(b.address);
    expect(JSON.stringify(createNotification.mock.calls)).not.toContain(b.address);
    expect(await files()).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('does not take a sender another person confirmed', async () => {
    const a = await person({ sender: null });
    await person();
    await ingest(mailTo({ to: [a.address] }));
    expect(await rowsOf(a.id)).toMatchObject([{ reject_reason: 'sender_unconfirmed' }]);
    expect(await files()).toEqual([]);
  });

  const noAnswerOnce = () =>
    dkimVerify.mockImplementationOnce(async () => ({
      results: [
        {
          signingDomain: 'example.org',
          signingHeaders: { keys: 'From: Subject' },
          status: { result: 'temperror' },
        },
      ],
      fromFields: 1,
      headerFrom: [SENDER],
    }));

  it('keeps the mail of a confirmed sender while the DKIM check is undecided', async () => {
    const { id, address } = await person();
    const raw = mailTo({ to: [address] });

    noAnswerOnce();
    await expect(ingest(raw)).rejects.toThrow('DKIM check undecided');
    expect(await rowsOf(id)).toHaveLength(0);

    await ingest(raw);
    expect(await rowsOf(id)).toMatchObject([{ status: 'accepted' }]);
  });

  it('records a mail that is still undecided on the last try', async () => {
    const { id, address } = await person();

    noAnswerOnce();
    await ingest(mailTo({ to: [address] }), false, true);

    expect(await rowsOf(id)).toMatchObject([
      { status: 'rejected', reject_reason: 'not_authentic', from_address: SENDER },
    ]);
  });

  it('records a mail that cannot be stored on the last try', async () => {
    const { id, address } = await person();
    await pool.query(
      `ALTER TABLE mail_inbox_attachments ADD CONSTRAINT test_last CHECK (name <> 'kaputt.txt')`
    );
    try {
      await ingest(withAttachment([address], 'kaputt.txt'), false, true);
    } finally {
      await pool.query('ALTER TABLE mail_inbox_attachments DROP CONSTRAINT test_last');
    }

    expect(await rowsOf(id)).toMatchObject([
      { status: 'rejected', reject_reason: 'processing_failed', subject: null, raw_file: null },
    ]);
    expect(await files()).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('records an undecided mail of an unconfirmed sender as not authentic', async () => {
    const { id, address } = await person({ sender: null });

    noAnswerOnce();
    await ingest(mailTo({ to: [address] }));

    expect(await rowsOf(id)).toMatchObject([
      { status: 'rejected', reject_reason: 'not_authentic' },
    ]);
  });

  it('does not keep an undecided mail our mail server refused', async () => {
    const { id, address } = await person();

    noAnswerOnce();
    await ingest(
      mailTo({
        to: [address],
        authentic: false,
        headers: [
          `Authentication-Results: ${config.authservId}; dmarc=fail header.from=example.org`,
        ],
      })
    );

    expect(await rowsOf(id)).toMatchObject([
      { status: 'rejected', reject_reason: 'not_authentic' },
    ]);
  });

  it('rejects a mail that is not authentic', async () => {
    const { id, address } = await person();
    await ingest(mailTo({ to: [address], authentic: false }));
    expect(await rowsOf(id)).toMatchObject([
      { reject_reason: 'not_authentic', authentic: false, subject: null, raw_file: null },
    ]);
    expect(await files()).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('rejects a mail over the size limit without checking it', async () => {
    const { id, address } = await person();
    await ingest(mailTo({ to: [address], body: 'x'.repeat(25 * 1024 * 1024) }));
    expect(await rowsOf(id)).toMatchObject([
      { reject_reason: 'too_large', authentic: false, subject: null, body_text: '' },
    ]);
    expect(dkimVerify).not.toHaveBeenCalled();
    expect(await files()).toEqual([]);
  });

  it('stores an empty sender for several From addresses', async () => {
    const { id, address } = await person();
    await ingest(
      mailTo({ to: [address], headers: ['From: Max Muster <max@example.org>'], authentic: false })
    );
    expect(await rowsOf(id)).toMatchObject([{ status: 'rejected', from_address: '' }]);
  });

  it('keeps no trace of unknown addresses, missing access and out-of-office notes', async () => {
    const blocked = await person({ isAdmin: false, sender: null });
    await confirm(blocked.id, 'fremd@example.com');
    await ingest(mailTo({ to: ['nobody-abc123@mail.example.org'] }));
    await ingest(mailTo({ to: [blocked.address], from: 'fremd@example.com' }));
    // Neither is parsed, so no DNS lookup either.
    expect(dkimVerify).not.toHaveBeenCalled();

    const { address } = await person();
    await ingest(await fixture('out-of-office.eml', address));

    expect((await pool.query('SELECT 1 FROM mail_inbox_messages')).rows).toEqual([]);
    expect(await files()).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('leaves a trashed mail alone when it arrives again', async () => {
    const { id, address } = await person();
    const raw = mailTo({ to: [address] });
    await ingest(raw);
    await pool.query('UPDATE mail_inbox_messages SET deleted_at = now()');
    await ingest(raw);
    expect(await rowsOf(id)).toHaveLength(1);
    expect(await files()).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('rejects the 51st mail of a day; earlier days do not count', async () => {
    const { id, address } = await person();
    await seed(id, null, 50, '2 days');
    await seed(id, null, 49);
    await ingest(mailTo({ to: [address], messageId: 'fiftieth' }));
    await ingest(mailTo({ to: [address], messageId: 'fiftyfirst' }));

    const byKey = new Map((await rowsOf(id)).map((row) => [row.message_key, row]));
    expect(byKey.get('fiftieth@example.org')).toMatchObject({ status: 'accepted' });
    expect(byKey.get('fiftyfirst@example.org')).toMatchObject({
      status: 'rejected',
      reject_reason: 'quota',
      raw_file: null,
    });
  });

  it('records at most 50 rejected mails a day, unverified ones counted apart', async () => {
    const { id, address } = await person();
    await seed(id, 'not_authentic', 49);
    await ingest(mailTo({ to: [address], authentic: false }));
    await ingest(mailTo({ to: [address], authentic: false }));
    expect(await rowsOf(id)).toHaveLength(50);

    // Forged mails do not hide the row that offers to confirm a sender.
    await ingest(mailTo({ to: [address], from: 'fremd@example.com' }));
    expect(await rowsOf(id)).toHaveLength(51);
    await seed(id, 'sender_unconfirmed', 49);
    await ingest(mailTo({ to: [address], from: 'fremd@example.com' }));
    expect(await rowsOf(id)).toHaveLength(100);

    // The limit on rejected mails does not stop the person's own.
    await ingest(mailTo({ to: [address] }));
    expect((await rowsOf(id)).filter((row) => row.status === 'accepted')).toHaveLength(1);
  });

  it('removes the files when the transaction fails and takes the mail next time', async () => {
    const { id, address } = await person();
    const raw = withAttachment([address], 'kaputt.txt', 'kaputt');
    await pool.query(
      `ALTER TABLE mail_inbox_attachments ADD CONSTRAINT test_fail CHECK (name <> 'kaputt.txt')`
    );
    try {
      await expect(ingest(raw)).rejects.toThrow();
      expect(await rowsOf(id)).toEqual([]);
      expect(await files()).toEqual([]);
      expect(createNotification).not.toHaveBeenCalled();
    } finally {
      await pool.query('ALTER TABLE mail_inbox_attachments DROP CONSTRAINT test_fail');
    }
    await ingest(raw);
    expect(await rowsOf(id)).toHaveLength(1);
    expect(await files()).toHaveLength(2);
  });

  it('keeps the files when the connection drops after the commit', async () => {
    const { id, address } = await person();
    const raw = withAttachment([address], 'plan.txt');
    connection.lostAfterCommit = true;
    await expect(ingest(raw)).rejects.toThrow('connection lost');
    await ingest(raw);
    expect(await rowsOf(id)).toHaveLength(1);
    expect(await files()).toHaveLength(2);
  });

  it('rejects a signed mail replayed with a second subject', async () => {
    const { id, address } = await person();
    await ingest(mailTo({ to: [address], headers: ['Subject: Untergeschoben'] }));
    expect(await rowsOf(id)).toMatchObject([
      { status: 'rejected', reject_reason: 'not_authentic', subject: null },
    ]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('grants nothing and promises nothing when a gated feature is set to all', async () => {
    const admin = await person();
    const user = await person({ isAdmin: false, sender: null });
    await pool.query(
      `INSERT INTO early_access_requests (user_id, feature) VALUES ($1, 'mail-eingang')`,
      [user.id]
    );
    expect(await setFeatureStage('mail-eingang', 'de-DE', 'all', admin.id)).toBe(0);
    const { rows } = await pool.query('SELECT granted_at FROM early_access_requests');
    expect(rows).toEqual([{ granted_at: null }]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('serves the other recipients when one fails, and nobody twice', async () => {
    const a = await person();
    const b = await person({ sender: null });
    const raw = mailTo({ to: [a.address, b.address] });
    await pool.query(
      `CREATE FUNCTION test_fail() RETURNS trigger LANGUAGE plpgsql
         AS $$ BEGIN RAISE EXCEPTION 'test'; END $$`
    );
    await pool.query(
      `CREATE TRIGGER test_fail BEFORE INSERT ON mail_inbox_messages
         FOR EACH ROW WHEN (NEW.user_id = '${a.id}') EXECUTE FUNCTION test_fail()`
    );
    try {
      await expect(ingest(raw)).rejects.toThrow('test');
      expect(await rowsOf(b.id)).toHaveLength(1);
    } finally {
      await pool.query('DROP TRIGGER test_fail ON mail_inbox_messages');
      await pool.query('DROP FUNCTION test_fail()');
    }
    await ingest(raw);
    expect(await rowsOf(a.id)).toHaveLength(1);
    expect(await rowsOf(b.id)).toHaveLength(1);
    expect(await files()).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('keeps the mail when the notification fails', async () => {
    const { id, address } = await person();
    createNotification.mockRejectedValueOnce(new Error('down'));
    await expect(ingest(mailTo({ to: [address] }))).resolves.toBeUndefined();
    expect(await rowsOf(id)).toHaveLength(1);
  });

  it('is for instance admins only, whatever stage and grant say', async () => {
    const user = await person({ isAdmin: false });
    const admin = await person({ sender: null });
    await pool.query(
      `INSERT INTO early_access_stages (feature, country, stage)
       VALUES ('mail-eingang', 'de-DE', 'all')`
    );
    await pool.query(
      `INSERT INTO early_access_requests (user_id, feature, granted_at)
       VALUES ($1, 'mail-eingang', now())`,
      [user.id]
    );

    expect(await hasEarlyAccess(user.id, 'mail-eingang')).toBe(false);
    expect((await getOwnEarlyAccess(user.id)).offered).not.toContain('mail-eingang');
    expect(
      (await listFeatureStages()).find(({ feature }) => feature === 'mail-eingang')?.stages
    ).toEqual({ 'de-DE': 'admins', 'de-AT': 'admins' });
    await ingest(mailTo({ to: [user.address] }));
    expect(await rowsOf(user.id)).toEqual([]);

    // One person only can hold a confirmed address.
    await pool.query('DELETE FROM mail_inbox_senders WHERE user_id = $1', [user.id]);
    await confirm(admin.id, SENDER);
    await ingest(mailTo({ to: [admin.address] }));
    expect(await rowsOf(admin.id)).toMatchObject([{ status: 'accepted' }]);
  });
});
