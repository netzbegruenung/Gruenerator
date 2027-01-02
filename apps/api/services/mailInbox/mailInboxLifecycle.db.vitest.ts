/**
 * Papierkorb, data export and account deletion of mails against a real
 * PostgreSQL and a temporary upload directory. Other systems the export reads
 * are mocked.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (the CI job „Tests") and, like
 * `supportService.db.vitest.ts`, creates its own database.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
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
  tmpDir.path = fs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'mail-lifecycle-'));
  return {
    UPLOADS_ROOT: tmpDir.path,
    uploadsPath: (...segments: string[]) => nodePath.join(tmpDir.path, ...segments),
  };
});

vi.mock('./config.js', () => ({ mailInboxConfig: () => ({ domain: 'mail.example.org' }) }));
vi.mock('../memory/index.js', () => ({ memoryService: { list: async () => [] } }));
vi.mock('../privacy/shareInventory.js', () => ({
  listSharedContent: async () => ({ items: [], unavailable: [] }),
}));
vi.mock('../usage/userUsageStats.js', () => ({ computeUserUsage: async () => ({}) }));

const { getMessage, listMessages } = await import('./messages.js');
const { storeAttachment, storeRaw, MAIL_INBOX_DIR } = await import('./mailFiles.js');
const { deleteMailFilesOfUser } = await import('./mailTrash.js');
const { collectExportData } = await import('../privacy/dataExport.js');
const { trashHandlerFor } = await import('../trash/trashRegistry.js');

describe.skipIf(!url)('Mail-Eingang trash, export and account deletion', () => {
  const dbName = `mail_inbox_lifecycle_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const handler = trashHandlerFor('mail_inbox_message');
  let anna = '';

  async function person() {
    const id = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, 'Anna']);
    return id;
  }

  async function mail(
    userId: string,
    { subject = 'Radweg' as string | null, status = 'accepted', suffix = 'abc234' } = {}
  ) {
    const id = randomUUID();
    const attachmentId = randomUUID();
    const rawFile = status === 'accepted' ? `${randomUUID()}.eml` : null;
    await pool.query(
      `INSERT INTO mail_inbox_messages
         (id, user_id, slug_suffix, message_key, status, from_address, to_address, subject,
          body_text, raw_file)
       VALUES ($1, $2, $3, $4, $5, 'erika@example.org', 'anna@mail.example.org', $6, 'Wann?', $7)`,
      [id, userId, suffix, id, status, subject, rawFile]
    );
    if (rawFile) {
      await pool.query(
        `INSERT INTO mail_inbox_attachments (id, message_id, name, mime_type, size_bytes)
         VALUES ($1, $2, 'plan.txt', 'text/plain', 6)`,
        [attachmentId, id]
      );
      await storeRaw(rawFile, Buffer.from('raw'));
      await storeAttachment(attachmentId, Buffer.from('plan!\n'));
    }
    return { id, files: rawFile ? [rawFile, attachmentId] : [] };
  }

  const storedFiles = async () => (await readdir(MAIL_INBOX_DIR)).sort();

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
    await pool.query('DELETE FROM profiles');
    rmSync(path.join(tmpDir.path, 'mail-inbox'), { recursive: true, force: true });
    anna = await person();
  });

  it('moves a mail into the Papierkorb and back', async () => {
    const { id } = await mail(anna, { subject: null });

    expect(await handler.trash(anna, id)).toBe('ok');
    expect(await handler.trash(anna, id)).toBe('not_found');
    expect((await listMessages(anna, null)).messages).toEqual([]);
    expect(await handler.listTrashed(anna, { limit: 10, before: null })).toMatchObject([
      { kind: 'mail_inbox_message', id, title: 'Mail ohne Betreff' },
    ]);

    expect(await handler.restore(anna, id)).toBe('ok');
    expect(await getMessage(anna, id)).not.toBeNull();
  });

  it('keeps others and rejected mails out of the Papierkorb', async () => {
    const { id } = await mail(anna);
    const rejected = await mail(anna, { status: 'rejected', suffix: 'def456' });
    const max = await person();

    expect(await handler.trash(max, id)).toBe('not_found');
    expect(await handler.trash(anna, rejected.id)).toBe('not_found');
    await handler.trash(anna, id);
    expect(await handler.restore(max, id)).toBe('forbidden');
  });

  it('purges the row and the files of a trashed mail only', async () => {
    const gone = await mail(anna);
    const kept = await mail(anna, { suffix: 'def456' });

    expect(await handler.purge(gone.id, null)).toBe(false);
    for (const { id } of [gone, kept]) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, group_key)
         VALUES ($1, 'mail_inbox_message', 'Neue Mail: Radweg', $2)`,
        [anna, `mail-inbox:${id}`]
      );
    }
    await handler.trash(anna, gone.id);
    expect(await handler.purge(gone.id, null)).toBe(true);
    const notices = await pool.query('SELECT group_key FROM notifications');
    expect(notices.rows).toEqual([{ group_key: `mail-inbox:${kept.id}` }]);

    expect(await storedFiles()).toEqual([...kept.files].sort());
    const rows = await pool.query('SELECT id FROM mail_inbox_messages');
    expect(rows.rows).toEqual([{ id: kept.id }]);
    const attachments = await pool.query(
      'SELECT 1 FROM mail_inbox_attachments WHERE message_id = $1',
      [gone.id]
    );
    expect(attachments.rows).toEqual([]);
  });

  it('keeps the row of a mail whose file cannot be removed, for a later try', async () => {
    const { id, files } = await mail(anna);
    await handler.trash(anna, id);
    // A directory where the attachment was: `rm` without `recursive` fails on it.
    const blocked = path.join(MAIL_INBOX_DIR, files[1]!);
    rmSync(blocked);
    mkdirSync(blocked);

    await expect(handler.purge(id, null)).rejects.toThrow();
    const rows = await pool.query('SELECT 1 FROM mail_inbox_messages WHERE id = $1', [id]);
    expect(rows.rowCount).toBe(1);

    rmSync(blocked, { recursive: true });
    expect(await handler.purge(id, null)).toBe(true);
    expect(await storedFiles()).toEqual([]);
  });

  it('exports address, senders and untrashed mails, never the raw mail or a token', async () => {
    const trashed = await mail(anna, { subject: 'Geheim', suffix: 'def456' });
    const { files } = await mail(anna);
    await mail(anna, { subject: 'Abgelehnt', status: 'rejected', suffix: 'ghi789' });
    await handler.trash(anna, trashed.id);
    await pool.query(
      `INSERT INTO mail_inbox_addresses (user_id, local_part) VALUES ($1, 'anna-abc234')`,
      [anna]
    );
    await pool.query(
      `INSERT INTO mail_inbox_senders (user_id, email, token_hash)
       VALUES ($1, 'anna@example.org', 'tokenhash')`,
      [anna]
    );

    const { mailEingang } = await collectExportData(anna);

    expect(mailEingang.adresse).toBe('anna-abc234@mail.example.org');
    expect(mailEingang.absender).toMatchObject([
      { adresse: 'anna@example.org', bestaetigtAm: null },
    ]);
    expect(mailEingang.mails).toHaveLength(2);
    expect(mailEingang.mails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          betreff: 'Radweg',
          text: 'Wann?',
          anhaenge: [{ name: 'plan.txt', groesseBytes: 6 }],
        }),
        expect.objectContaining({ betreff: 'Abgelehnt', status: 'rejected' }),
      ])
    );
    const json = JSON.stringify(mailEingang);
    for (const secret of ['Geheim', 'tokenhash', '.eml', files[0]!]) {
      expect(json).not.toContain(secret);
    }
  });

  it('exports attachment names without characters that disguise them', async () => {
    const { id } = await mail(anna);
    await pool.query('UPDATE mail_inbox_attachments SET name = $1 WHERE message_id = $2', [
      'rechnung\u202Efdp.exe',
      id,
    ]);

    const { mailEingang } = await collectExportData(anna);

    expect(mailEingang.mails).toMatchObject([{ anhaenge: [{ name: 'rechnungfdp.exe' }] }]);
  });

  it("removes the files of all the person's mails, trashed ones included", async () => {
    const trashed = await mail(anna);
    await mail(anna, { suffix: 'def456' });
    await mail(anna, { status: 'rejected', suffix: 'ghi789' });
    const other = await mail(await person(), { suffix: 'jkl234' });
    await handler.trash(anna, trashed.id);

    await deleteMailFilesOfUser(anna);

    expect(await storedFiles()).toEqual([...other.files].sort());
  });
});
