/**
 * Reading and trashing mails against a real PostgreSQL: ownership, the
 * Papierkorb and paging are all SQL.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (the CI job „Tests") and, like
 * `supportService.db.vitest.ts`, creates its own database.
 */
import { randomUUID } from 'node:crypto';

import { mailInboxMessageSchema } from '@gruenerator/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { attachmentForDownload, getMessage, listMessages, trashMessage } =
  await import('./messages.js');
const { attachmentPath } = await import('./mailFiles.js');

describe.skipIf(!url)('Mail-Eingang messages', () => {
  const dbName = `mail_inbox_messages_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  let anna = '';
  let max = '';

  async function person() {
    const id = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, 'Anna']);
    return id;
  }

  async function mail(
    userId: string,
    {
      status = 'accepted',
      reason = null as string | null,
      authentic = true,
      receivedAt = '2027-01-01 10:00:00+00',
      suffix = 'abc234',
      from = 'erika@example.org',
      subject = 'Radweg' as string | null,
    } = {}
  ) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO mail_inbox_messages
         (id, user_id, slug_suffix, message_key, status, reject_reason, authentic, from_address,
          to_address, subject, body_text, raw_file, received_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $10, 'anna@mail.example.org',
               $11, 'Wann?', $8, $9)`,
      [id, userId, suffix, id, status, reason, authentic, `${id}.eml`, receivedAt, from, subject]
    );
    return id;
  }

  async function attach(messageId: string) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO mail_inbox_attachments (id, message_id, name, mime_type, size_bytes)
       VALUES ($1, $2, 'plan.txt', 'text/plain', 6)`,
      [id, messageId]
    );
    return id;
  }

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
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM profiles');
    anna = await person();
    max = await person();
  });

  it('gives the owner a mail by slug suffix and by id, without file names or headers', async () => {
    const id = await mail(anna);
    const attachment = await attach(id);

    const bySuffix = await getMessage(anna, 'abc234');
    expect(bySuffix).toEqual({
      id,
      slugSuffix: 'abc234',
      status: 'accepted',
      rejectReason: null,
      from: 'erika@example.org',
      to: 'anna@mail.example.org',
      subject: 'Radweg',
      receivedAt: '2027-01-01T10:00:00.000Z',
      sentAt: null,
      text: 'Wann?',
      attachmentCount: 1,
      attachments: [{ id: attachment, name: 'plan.txt', mimeType: 'text/plain', sizeBytes: 6 }],
      spamSuspect: false,
      canConfirmSender: false,
    });
    expect(await getMessage(anna, id)).toEqual(bySuffix);
    // No `<name>-<suffix>`: a mail's URL never carries its subject.
    expect(await getMessage(anna, 'radweg-abc234')).toBeNull();
    expect(await attachmentForDownload(anna, attachment)).toEqual({
      path: attachmentPath(attachment),
      name: 'plan.txt',
      sizeBytes: 6,
    });
  });

  it('shows another person nothing of it', async () => {
    const id = await mail(anna);
    const attachment = await attach(id);

    expect(await getMessage(max, id)).toBeNull();
    expect(await getMessage(max, 'abc234')).toBeNull();
    expect(await attachmentForDownload(max, attachment)).toBeNull();
    expect(await trashMessage(max, id)).toBe(false);
    expect((await listMessages(max, null)).messages).toEqual([]);
    expect(await getMessage(anna, id)).not.toBeNull();
  });

  it('downloads neither a missing attachment nor one of a rejected mail', async () => {
    const rejected = await mail(anna, { status: 'rejected', reason: 'sender_unconfirmed' });
    const attachment = await attach(rejected);

    expect(await attachmentForDownload(anna, randomUUID())).toBeNull();
    expect(await attachmentForDownload(anna, attachment)).toBeNull();
  });

  it('answers in the contract shape for a rejected mail without sender and subject', async () => {
    const id = await mail(anna, {
      status: 'rejected',
      reason: 'not_authentic',
      authentic: false,
      from: '',
      subject: null,
    });

    const parsed = mailInboxMessageSchema.parse(await getMessage(anna, id));
    expect(parsed).toMatchObject({ from: '', subject: null, canConfirmSender: false });
  });

  it('names an attachment without characters that disguise it', async () => {
    const id = await mail(anna);
    const attachment = await attach(id);
    await pool.query('UPDATE mail_inbox_attachments SET name = $1 WHERE id = $2', [
      'rechnung\u202Efdp.exe',
      attachment,
    ]);

    expect((await getMessage(anna, id))?.attachments[0]?.name).toBe('rechnungfdp.exe');
  });

  it('hides a trashed mail and its attachments', async () => {
    const id = await mail(anna);
    const attachment = await attach(id);

    expect(await trashMessage(anna, id)).toBe(true);
    expect(await trashMessage(anna, id)).toBe(false);
    expect((await listMessages(anna, null)).messages).toEqual([]);
    expect(await getMessage(anna, id)).toBeNull();
    expect(await getMessage(anna, 'abc234')).toBeNull();
    expect(await attachmentForDownload(anna, attachment)).toBeNull();
  });

  it('offers to confirm the sender only of an authentic mail, and never trashes a rejected one', async () => {
    const offered = await mail(anna, {
      status: 'rejected',
      reason: 'sender_unconfirmed',
      suffix: 'aaaaaa',
    });
    await mail(anna, {
      status: 'rejected',
      reason: 'sender_unconfirmed',
      authentic: false,
      suffix: 'bbbbbb',
    });

    const { messages } = await listMessages(anna, null);
    expect(messages.filter((m) => m.canConfirmSender).map((m) => m.id)).toEqual([offered]);
    expect(await trashMessage(anna, offered)).toBe(false);
  });

  it('pages without gaps through mails that differ by microseconds or not at all', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 120; i++) {
      // Forty share one timestamp, the others are a microsecond apart.
      const micro = String(i < 40 ? 0 : i).padStart(6, '0');
      ids.push(
        await mail(anna, {
          receivedAt: `2027-01-01 10:00:00.${micro}+00`,
          suffix: `s${String(i).padStart(5, '0')}`,
        })
      );
    }

    const seen: string[] = [];
    let before: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof listMessages>> = await listMessages(anna, before);
      expect(page.messages.length).toBeLessThanOrEqual(50);
      seen.push(...page.messages.map((m) => m.id));
      before = page.nextBefore;
    } while (before);

    // Newest first; mails of the same instant by id, descending.
    expect(seen).toEqual([...ids.slice(40).reverse(), ...ids.slice(0, 40).sort().reverse()]);
  });

  it('starts at the first page for a cursor it cannot read', async () => {
    await mail(anna);
    for (const cursor of [
      'nope',
      `2027-02-30T10:00:00.000000Z_${randomUUID()}`,
      `2027-13-01T10:00:00.000000Z_${randomUUID()}`,
      `2027-01-01T10:00:00.000000Z_${'-'.repeat(36)}`,
    ]) {
      expect((await listMessages(anna, cursor)).messages).toHaveLength(1);
    }
  });
});
