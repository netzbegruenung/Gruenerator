/**
 * Domain kaufen gegen ein echtes PostgreSQL: Verlängerung, Kündigung, Erstattung. AutoDNS und
 * Mollie sind Attrappen; geprüft wird, dass Geld ohne Domain nie liegen bleibt und dass eine
 * bezahlte Domain nie gekündigt wird.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../config/env.js', () => ({
  env: {
    SITES_HOST: 'grsites.de',
    SITES_CUSTOM_DOMAIN_TARGET: 'grsites.de',
    PRIMARY_DOMAIN: 'gruenerator.eu',
    BASE_URL: 'https://api.gruenerator.eu',
    WEB_BASE_URL: 'https://gruenerator.eu',
  },
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (text: string, params?: unknown[]) => (await pool.query(text, params)).rows,
  }),
}));
vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin: async () => true }));
const notify = vi.fn(async () => null);
vi.mock('../notifications/NotificationService.js', () => ({ createNotification: notify }));
vi.mock('./customDomains.js', () => ({
  checkSiteDomain: vi.fn(),
  customDomainTarget: () => 'grsites.de',
  getSiteDomain: vi.fn(async () => ({ domain: null, target: 'grsites.de', target_addresses: [] })),
  isOwnDomain: () => false,
  removeSiteDomain: vi.fn(),
  setSiteDomain: vi.fn(),
}));

const orders = await import('./domainOrders.js');
const { PaymentProviderUnavailableError } = await import('../payments/mollie.js');

const DAY = 24 * 60 * 60 * 1000;
const USER = randomUUID();

function fakes() {
  const autodns = {
    availability: vi.fn(async (names: string[]) => new Map(names.map((n) => [n, true]))),
    createContact: vi.fn(async () => '123'),
    createZone: vi.fn(async () => {}),
    createDomain: vi.fn(async () => {}),
    domainInfo: vi.fn(async (): Promise<{ active: boolean; payable: string | null } | null> => ({
      active: true,
      payable: null,
    })),
    cancelAtExpiry: vi.fn(async () => {}),
    createAuthCode: vi.fn(async () => 'AUTH-123'),
  };
  const payments = new Map<string, string>();
  let next = 0;
  const mollie = {
    createPayment: vi.fn(async () => {
      const id = `tr_test${++next}`;
      payments.set(id, 'open');
      return { id, status: 'open' as const, checkoutUrl: `https://mollie.test/${id}` };
    }),
    getPayment: vi.fn(async (id: string) => ({
      id,
      status: (payments.get(id) ?? 'open') as 'open',
      checkoutUrl: `https://mollie.test/${id}`,
    })),
    refund: vi.fn(async () => {}),
  };
  return { autodns, mollie, payments };
}

let c: ReturnType<typeof fakes>;

async function activeOrder(expiresAt: Date): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO site_domain_orders (profile_id, domain, status, price_cents, autodns_contact_id,
       mollie_payment_id, expires_at)
     VALUES ($1, $2, 'active', 1500, '123', $3, $4) RETURNING id`,
    [USER, `anna-${randomUUID().slice(0, 8)}.de`, `tr_first_${randomUUID()}`, expiresAt]
  );
  return rows[0]!.id;
}

const renewalOf = async (orderId: string) =>
  (
    await pool.query<{
      status: string;
      mollie_payment_id: string | null;
      refunded_at: Date | null;
    }>(`SELECT * FROM site_domain_renewals WHERE order_id = $1`, [orderId])
  ).rows;
const orderRow = async (orderId: string) =>
  (await pool.query(`SELECT * FROM site_domain_orders WHERE id = $1`, [orderId])).rows[0] as {
    status: string;
    expires_at: Date | null;
    refunded_at: Date | null;
    domain: string;
  };

describe.skipIf(!url)('site domain orders gegen Postgres', () => {
  const dbName = `domainorders_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      USER,
      `${USER}@example.invalid`,
    ]);
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    c = fakes();
    orders.setDomainOrderClients({ autodns: c.autodns, mollie: c.mollie });
    notify.mockClear();
    await pool.query(`DELETE FROM site_domain_orders`);
  });

  it('opens one renewal 42 days ahead, reminds once, then cancels at expiry', async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 40 * DAY);
    const id = await activeOrder(expiresAt);

    await orders.sweepDomainOrders(now);
    await orders.sweepDomainOrders(now);
    expect(await renewalOf(id)).toMatchObject([{ status: 'due' }]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'site_domain_renewal', userId: USER })
    );

    // 20 days before expiry = 6 days before the cutoff: reminder, once.
    const reminderDay = new Date(expiresAt.getTime() - 20 * DAY);
    await orders.sweepDomainOrders(reminderDay);
    await orders.sweepDomainOrders(reminderDay);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(c.autodns.cancelAtExpiry).not.toHaveBeenCalled();

    const cutoff = new Date(expiresAt.getTime() - 13 * DAY);
    await orders.sweepDomainOrders(cutoff);
    expect(c.autodns.cancelAtExpiry).toHaveBeenCalledTimes(1);
    expect(await renewalOf(id)).toMatchObject([{ status: 'lapsed' }]);
    expect(notify).toHaveBeenCalledTimes(3);
  });

  it('keeps the renewal due when the cancelation fails, and retries it', async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 40 * DAY);
    const id = await activeOrder(expiresAt);
    await orders.sweepDomainOrders(now);
    c.autodns.cancelAtExpiry.mockRejectedValueOnce(new Error('E0000 nope'));
    const cutoff = new Date(expiresAt.getTime() - 13 * DAY);
    await orders.sweepDomainOrders(cutoff);
    expect(await renewalOf(id)).toMatchObject([{ status: 'due' }]);
    await orders.sweepDomainOrders(cutoff);
    expect(await renewalOf(id)).toMatchObject([{ status: 'lapsed' }]);
  });

  it('a paid renewal is never cancelled; a payment after the cancelation is refunded', async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 40 * DAY);
    const id = await activeOrder(expiresAt);
    const site = await pool.query<{ id: string }>(
      `INSERT INTO user_sites (user_id, subdomain, site_title) VALUES ($1, $2, 'T') RETURNING id`,
      [USER, `anna${randomUUID().slice(0, 6)}`]
    );
    await pool.query(`UPDATE site_domain_orders SET site_id = $2 WHERE id = $1`, [
      id,
      site.rows[0]!.id,
    ]);
    await orders.sweepDomainOrders(now);

    const first = await orders.renewDomain(site.rows[0]!.id, now);
    expect(first).toMatchObject({ ok: true });
    // An open checkout is handed out again instead of a second payment.
    expect(await orders.renewDomain(site.rows[0]!.id, now)).toEqual(first);
    expect(c.mollie.createPayment).toHaveBeenCalledTimes(1);

    const [renewal] = await renewalOf(id);
    c.payments.set(renewal!.mollie_payment_id!, 'paid');
    await orders.syncOrderByPayment(renewal!.mollie_payment_id!);
    expect(await renewalOf(id)).toMatchObject([{ status: 'paid' }]);
    await orders.sweepDomainOrders(new Date(expiresAt.getTime() - 13 * DAY));
    expect(c.autodns.cancelAtExpiry).not.toHaveBeenCalled();

    // Late payment: lapsed first, money arrives afterwards.
    await pool.query(
      `UPDATE site_domain_renewals SET status = 'lapsed', refunded_at = NULL WHERE order_id = $1`,
      [id]
    );
    await orders.syncOrderByPayment(renewal!.mollie_payment_id!);
    expect(c.mollie.refund).toHaveBeenCalledTimes(1);
    expect((await renewalOf(id))[0]!.refunded_at).not.toBeNull();
    await orders.syncOrderByPayment(renewal!.mollie_payment_id!);
    expect(c.mollie.refund).toHaveBeenCalledTimes(1);
  });

  it('after the billing day: follows a renewal, ends a domain that is gone', async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() - DAY);
    const renewed = await activeOrder(expiresAt);
    await pool.query(`UPDATE site_domain_orders SET updated_at = NOW() - interval '1 day'`);
    const nextYear = new Date(expiresAt.getTime() + 365 * DAY).toISOString();
    c.autodns.domainInfo.mockResolvedValue({ active: true, payable: nextYear });
    await orders.sweepDomainOrders(now);
    expect((await orderRow(renewed)).expires_at?.toISOString()).toBe(nextYear);

    const gone = await activeOrder(expiresAt);
    await pool.query(
      `UPDATE site_domain_orders SET updated_at = NOW() - interval '1 day'
      WHERE id = $1`,
      [gone]
    );
    c.autodns.domainInfo.mockResolvedValue(null);
    await orders.sweepDomainOrders(now);
    expect((await orderRow(gone)).status).toBe('ended');
  });

  it('ends a domain moved away before its renewal, without a notice', async () => {
    const now = new Date();
    const id = await activeOrder(new Date(now.getTime() + 40 * DAY));
    c.autodns.domainInfo.mockResolvedValue(null);
    await orders.sweepDomainOrders(now);
    expect((await orderRow(id)).status).toBe('ended');
    expect(await renewalOf(id)).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('refunds a registration that never showed up, and retries a refund that failed', async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO site_domain_orders (profile_id, domain, status, price_cents, autodns_contact_id,
         mollie_payment_id, updated_at)
       VALUES ($1, 'lost-anna.de', 'registering', 1500, '123', 'tr_lost', NOW() - interval '8 days')
       RETURNING id`,
      [USER]
    );
    const id = rows[0]!.id;
    c.autodns.domainInfo.mockResolvedValue(null);
    // Fails in the step that fails the order and in the same sweep's refund pass.
    c.mollie.refund
      .mockRejectedValueOnce(new PaymentProviderUnavailableError('down'))
      .mockRejectedValueOnce(new PaymentProviderUnavailableError('down'));
    await orders.sweepDomainOrders(new Date());
    expect((await orderRow(id)).status).toBe('failed');
    expect((await orderRow(id)).refunded_at).toBeNull();

    await orders.sweepDomainOrders(new Date());
    expect(c.mollie.refund).toHaveBeenCalledTimes(3);
    expect((await orderRow(id)).refunded_at).not.toBeNull();
    await orders.sweepDomainOrders(new Date());
    expect(c.mollie.refund).toHaveBeenCalledTimes(3);
  });

  it('closes the order when Mollie cannot take the payment, so the name is free again', async () => {
    const site = await pool.query<{ id: string }>(
      `INSERT INTO user_sites (user_id, subdomain, site_title) VALUES ($1, $2, 'T') RETURNING id`,
      [USER, `bernd${randomUUID().slice(0, 6)}`]
    );
    c.mollie.createPayment.mockRejectedValueOnce(new PaymentProviderUnavailableError('down'));
    const input = {
      siteId: site.rows[0]!.id,
      siteHandle: 'bernd',
      userId: USER,
      domain: 'grüne-bernd.de',
      owner: {
        type: 'person' as const,
        first_name: 'Bernd',
        last_name: 'B',
        street: 'Weg 1',
        postal_code: '10115',
        city: 'Berlin',
        country: 'DE' as const,
        email: 'b@example.org',
        phone: '+49 30 1234567',
      },
    };
    expect(await orders.placeDomainOrder(input)).toEqual({
      ok: false,
      reason: 'payment_unavailable',
    });
    const again = await orders.placeDomainOrder(input);
    expect(again).toMatchObject({
      ok: true,
      order: { domain: 'xn--grne-bernd-beb.de', display_domain: 'grüne-bernd.de' },
    });
  });
});
