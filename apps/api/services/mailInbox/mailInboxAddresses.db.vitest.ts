/**
 * Addresses and confirmed senders against a real PostgreSQL. Mail and Redis are
 * mocked.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (the CI job „Tests") and, like
 * `supportService.db.vitest.ts`, creates its own database.
 */
import { createHash, randomUUID } from 'node:crypto';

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

vi.mock('./config.js', () => ({
  mailInboxConfig: () => ({ domain: 'mail.example.org' }),
}));

const sendMail = vi.hoisted(() =>
  vi.fn(async (_p: { recipientEmail: string; confirmUrl: string }) => true)
);
vi.mock('../email/emailService.js', () => ({ sendMailInboxConfirmEmail: sendMail }));

const counters = vi.hoisted(() => new Map<string, number>());
vi.mock('../../utils/redis/index.js', () => ({
  redisClient: {
    isReady: true,
    multi: () => {
      let key = '';
      const chain = {
        set: () => chain,
        incr: (k: string) => {
          key = k;
          return chain;
        },
        exec: async () => {
          counters.set(key, (counters.get(key) ?? 0) + 1);
          return ['OK', counters.get(key)];
        },
      };
      return chain;
    },
  },
}));

const { ensureAddress, ownerOfAddress, replaceAddress } = await import('./addresses.js');
const { addSender, confirmSender, isConfirmedSender, removeSender } = await import('./senders.js');

/** The token of the most recent confirmation mail. */
const lastToken = () =>
  new URL(sendMail.mock.calls.at(-1)![0].confirmUrl).searchParams.get('bestaetigen')!;

describe.skipIf(!url)('Mail-Eingang addresses and senders', () => {
  const dbName = `mail_inbox_addr_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  async function person(name = 'Anna Müller'): Promise<string> {
    const id = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, name]);
    return id;
  }

  /** Lets the hourly limit start over. */
  const nextHour = () => counters.clear();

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
    await pool.query('DELETE FROM mail_inbox_senders');
    counters.clear();
    sendMail.mockClear();
  });

  it('keeps one address per person, also under concurrent calls', async () => {
    const id = await person();
    const [first, second] = await Promise.all([ensureAddress(id), ensureAddress(id)]);
    expect(first).toBe(second);
    expect(first).toMatch(/^anna-mueller-[a-z0-9]{6}@mail\.example\.org$/);
    expect(await ensureAddress(id)).toBe(first);
  });

  it('retires the old address on replacement', async () => {
    const id = await person();
    const old = await ensureAddress(id);
    const fresh = await replaceAddress(id);
    expect(fresh).not.toBe(old);
    expect(await ownerOfAddress(old)).toBeNull();
    expect(await ownerOfAddress(fresh.toUpperCase())).toBe(id);
    expect(await ownerOfAddress(fresh.replace('mail.example.org', 'example.org'))).toBeNull();
  });

  it('stores only the hash and confirms once', async () => {
    const id = await person();
    const added = await addSender(id, '  Eva@Example.org ');
    expect(added).toMatchObject({
      ok: true,
      sender: { email: 'eva@example.org', confirmed: false },
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ recipientEmail: 'eva@example.org' })
    );
    const token = lastToken();
    const { rows } = await pool.query('SELECT token_hash FROM mail_inbox_senders');
    expect(rows[0].token_hash).toBe(createHash('sha256').update(token).digest('hex'));

    expect(await confirmSender(await person(), token)).toBeNull();
    expect(await isConfirmedSender(id, 'eva@example.org')).toBe(false);
    expect(await confirmSender(id, token)).toMatchObject({ confirmed: true });
    expect(await isConfirmedSender(id, 'EVA@example.org')).toBe(true);
    expect(await confirmSender(id, token)).toBeNull();

    // Adding it again sends nothing.
    sendMail.mockClear();
    expect(await addSender(id, 'eva@example.org')).toMatchObject({
      ok: true,
      sender: { confirmed: true },
    });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('refuses an expired token and renews it on the next call', async () => {
    const id = await person();
    await addSender(id, 'eva@example.org');
    const old = lastToken();
    await pool.query(
      `UPDATE mail_inbox_senders SET token_expires_at = now() - interval '1 minute'`
    );
    expect(await confirmSender(id, old)).toBeNull();

    await addSender(id, 'eva@example.org');
    expect(await confirmSender(id, lastToken())).not.toBeNull();
  });

  it('confirms an address for one person only', async () => {
    const a = await person();
    const b = await person();
    await addSender(a, 'eva@example.org');
    const tokenA = lastToken();
    await addSender(b, 'eva@example.org');
    const tokenB = lastToken();

    expect(await confirmSender(a, tokenA)).not.toBeNull();
    expect(await confirmSender(b, tokenB)).toBeNull();
    // Asking for a taken address costs a slot of the hourly limit too; b used one above.
    for (let i = 0; i < 4; i++) {
      expect(await addSender(b, 'eva@example.org')).toEqual({ ok: false, code: 'SENDER_TAKEN' });
    }
    expect(await addSender(b, 'eva@example.org')).toEqual({ ok: false, code: 'RATE_LIMITED' });
  });

  it('refuses the eleventh sender, also under concurrent calls', async () => {
    const id = await person();
    for (let i = 0; i < 9; i++) {
      nextHour();
      await addSender(id, `s${i}@example.org`);
    }
    nextHour();
    const results = await Promise.all([
      addSender(id, 'ten@example.org'),
      addSender(id, 'eleven@example.org'),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, code: 'SENDER_LIMIT' });
    // An existing row does not count as new.
    expect(await addSender(id, 's0@example.org')).toMatchObject({ ok: true });
  });

  it('sends at most five mails per hour', async () => {
    const id = await person();
    for (let i = 0; i < 5; i++) await addSender(id, 'eva@example.org');
    expect(await addSender(id, 'eva@example.org')).toEqual({ ok: false, code: 'RATE_LIMITED' });
    expect(sendMail).toHaveBeenCalledTimes(5);
  });

  it('fails when the mail cannot be sent', async () => {
    sendMail.mockResolvedValueOnce(false);
    await expect(addSender(await person(), 'eva@example.org')).rejects.toThrow('could not be sent');
  });

  it('rejects anything but one plain address', async () => {
    const id = await person();
    for (const email of ['a@example.org\r\nBcc: b@example.org', 'a@example.org, b@example.org']) {
      await expect(addSender(id, email)).rejects.toThrow();
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('removes only an own sender', async () => {
    const id = await person();
    const added = await addSender(id, 'eva@example.org');
    if (!added.ok) throw new Error('not added');
    await confirmSender(id, lastToken());
    expect(await removeSender(await person(), added.sender.id)).toBe(false);
    expect(await isConfirmedSender(id, 'eva@example.org')).toBe(true);
    expect(await removeSender(id, added.sender.id)).toBe(true);
    expect(await isConfirmedSender(id, 'eva@example.org')).toBe(false);
  });
});
