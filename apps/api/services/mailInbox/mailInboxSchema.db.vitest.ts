/**
 * The Mail-Eingang tables against a real PostgreSQL: the unique keys that keep
 * addresses and messages apart, and that the Drizzle schema matches the DDL.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (the CI job „Tests") and, like
 * `supportService.db.vitest.ts`, creates its own database.
 */
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  mailInboxAddresses,
  mailInboxAttachments,
  mailInboxMessages,
  mailInboxSenders,
} from '../../database/schema/mailInbox.js';
import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;

const person = randomUUID();
const other = randomUUID();

describe.skipIf(!url)('Mail-Eingang schema', () => {
  const dbName = `mail_inbox_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  let pool: pg.Pool;

  const address = (userId: string, localPart: string) =>
    pool.query('INSERT INTO mail_inbox_addresses (user_id, local_part) VALUES ($1, $2)', [
      userId,
      localPart,
    ]);

  const message = (userId: string, messageKey: string) => ({
    user_id: userId,
    slug_suffix: randomUUID().slice(0, 6),
    message_key: messageKey,
    status: 'accepted' as const,
    from_address: 'eva@example.org',
    to_address: 'abc123@mail.example.org',
  });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id) VALUES ($1), ($2)', [person, other]);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  it('stores one row in each table through the Drizzle schema', async () => {
    const db = drizzle(pool);
    await db.insert(mailInboxAddresses).values({ user_id: person, local_part: 'first' });
    await db.insert(mailInboxSenders).values({ user_id: person, email: 'eva@example.org' });
    const [mail] = await db.insert(mailInboxMessages).values(message(person, 'm1')).returning();
    expect(mail).toMatchObject({
      authentic: false,
      spam_suspect: false,
      body_text: '',
      raw_file: null,
      reject_reason: null,
      deleted_at: null,
      received_at: expect.any(Date),
    });
    await db
      .insert(mailInboxAttachments)
      .values({ message_id: mail.id, name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 12 });

    // The cascade takes the attachments with their message.
    await db.delete(mailInboxMessages).where(eq(mailInboxMessages.id, mail.id));
    expect(await db.select().from(mailInboxAttachments)).toEqual([]);
  });

  it('allows one active address per person', async () => {
    await address(other, 'active');
    await expect(address(other, 'second')).rejects.toMatchObject({ code: '23505' });
  });

  it('never hands out a retired local part again', async () => {
    const owner = randomUUID();
    await pool.query('INSERT INTO profiles (id) VALUES ($1)', [owner]);
    await address(owner, 'retired');
    await pool.query('UPDATE mail_inbox_addresses SET retired_at = now() WHERE user_id = $1', [
      owner,
    ]);
    await expect(address(owner, 'retired')).rejects.toMatchObject({ code: '23505' });
    // The person can get a new one.
    await address(owner, 'fresh');
  });

  it('stores a message key once per person', async () => {
    const db = drizzle(pool);
    await db.insert(mailInboxMessages).values(message(person, 'dup'));
    await expect(db.insert(mailInboxMessages).values(message(person, 'dup'))).rejects.toMatchObject(
      { cause: { code: '23505' } }
    );
    await db.insert(mailInboxMessages).values(message(other, 'dup'));
  });
});
