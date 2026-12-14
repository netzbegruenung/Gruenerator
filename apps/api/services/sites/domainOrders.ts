/**
 * Domain kaufen: anbieten, bestellen, nach der Zahlung registrieren, mit der Website verbinden.
 *
 * Erst bezahlen (Mollie), dann registrieren (AutoDNS). Nach der Zahlung legt der Grünerator die
 * Zone selbst an, mit A/AAAA auf `SITES_CUSTOM_DOMAIN_TARGET` und dem TXT-Nachweis aus
 * `setSiteDomain`. Ab da ist die gekaufte Domain eine ganz normale eigene Domain (`site_domains`):
 * dieselbe Prüfung, dasselbe Zertifikat, dieselbe Auslieferung.
 *
 * `syncDomainOrder` ist der einzige Schritt nach vorn. Ihn rufen der Mollie-Webhook (schnell) und
 * der Hintergrundlauf im Master-Prozess (falls ein Webhook fehlt oder ein Anbieter kurz weg war).
 */
import {
  normalizeSiteHostname,
  SITE_DOMAIN_TLD_PRICES,
  type SiteDomainOffer,
  type SiteDomainOrder,
  type SiteDomainOrderStatus,
  type SiteDomainOwner,
  type SiteDomainPurchaseResponse,
  type SiteDomainTld,
  siteDomainTldSchema,
} from '@gruenerator/contracts';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';

import { env } from '../../config/env.js';
import { siteDomainOrders, type SiteDomainOrderRow } from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import {
  createMollieClient,
  type MollieClient,
  mollieConfigured,
  type MolliePaymentStatus,
} from '../payments/mollie.js';
import { isUniqueViolation } from '../trash/ownedRowTrash.js';

import {
  checkSiteDomain,
  customDomainTarget,
  getSiteDomain,
  isOwnDomain,
  setSiteDomain,
} from './customDomains.js';
import {
  type AutoDnsClient,
  autoDnsConfig,
  createAutoDnsClient,
  RegistrarUnavailableError,
  type ZoneRecord,
} from './domainRegistrar/autodns.js';
import { type PublishLocale } from './publishLocale.js';

const log = createLogger('domainOrders');

/** Vorerst nur Instanz-Admins: Preise, AGB und Steuerfragen sind noch offen (#6628). */
export const DOMAIN_PURCHASE_ADMIN_ONLY = true;

export const MOLLIE_WEBHOOK_PATH = '/api/payments/mollie/site-domains';

const OPEN_STATUSES: SiteDomainOrderStatus[] = ['awaiting_payment', 'paid', 'registering'];

let clients: { autodns: AutoDnsClient; mollie: MollieClient } | null = null;

function getClients(): { autodns: AutoDnsClient; mollie: MollieClient } | null {
  if (clients) return clients;
  const config = autoDnsConfig();
  if (!config || !mollieConfigured() || !customDomainTarget()) return null;
  clients = { autodns: createAutoDnsClient(config), mollie: createMollieClient() };
  return clients;
}

/** For the tests. */
export function setDomainOrderClients(next: typeof clients): void {
  clients = next;
}

export function domainPurchaseEnabled(): boolean {
  return getClients() !== null;
}

async function mayBuy(userId: string): Promise<boolean> {
  if (!domainPurchaseEnabled()) return false;
  return !DOMAIN_PURCHASE_ADMIN_ONLY || (await isInstanceAdmin(userId));
}

/** Austrian sites see .at first; .de only in Germany, where it is the obvious choice. */
export function tldsFor(locale: PublishLocale): SiteDomainTld[] {
  return locale === 'de-AT' ? ['at', 'eu', 'de'] : ['de', 'eu'];
}

/** The zone a bought domain starts with: apex and www on our addresses, plus the TXT proof. */
export function buildZoneRecords(
  addresses: string[],
  verifyRecordName: string,
  verifyRecordValue: string,
  origin: string
): ZoneRecord[] {
  const ttl = 3600;
  const relative = verifyRecordName.endsWith(`.${origin}`)
    ? verifyRecordName.slice(0, -(origin.length + 1))
    : verifyRecordName;
  const pointing = addresses.flatMap((value) => {
    const type = value.includes(':') ? ('AAAA' as const) : ('A' as const);
    return [
      { name: '', type, value, ttl },
      { name: 'www', type, value, ttl },
    ];
  });
  return [...pointing, { name: relative, type: 'TXT', value: verifyRecordValue, ttl }];
}

/** Where a payment state moves an order that is still waiting for it; null = stays. */
export function statusAfterPayment(payment: MolliePaymentStatus): SiteDomainOrderStatus | null {
  if (payment === 'paid') return 'paid';
  if (payment === 'canceled' || payment === 'expired' || payment === 'failed') return 'cancelled';
  return null;
}

function toOrder(row: SiteDomainOrderRow): SiteDomainOrder {
  return {
    id: row.id,
    domain: row.domain,
    status: row.status,
    problem: row.problem,
    price_cents: row.price_cents,
    checkout_url: row.status === 'awaiting_payment' ? row.checkout_url : null,
    created_at: row.created_at.toISOString(),
  };
}

async function latestOrder(siteId: string): Promise<SiteDomainOrderRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(eq(siteDomainOrders.site_id, siteId))
    .orderBy(desc(siteDomainOrders.created_at))
    .limit(1);
  return rows[0] ?? null;
}

export async function getDomainPurchase(
  siteId: string,
  userId: string
): Promise<SiteDomainPurchaseResponse> {
  const enabled = await mayBuy(userId);
  const order = enabled ? await latestOrder(siteId) : null;
  return { enabled, order: order ? toOrder(order) : null };
}

export type OfferResult =
  | { ok: true; offers: SiteDomainOffer[] }
  | { ok: false; reason: 'disabled' | 'invalid' | 'registrar_unavailable' };

export async function offerDomains(
  userId: string,
  label: string,
  locale: PublishLocale
): Promise<OfferResult> {
  const c = getClients();
  if (!c || !(await mayBuy(userId))) return { ok: false, reason: 'disabled' };
  const names = tldsFor(locale).map((tld) => ({ tld, domain: `${label}.${tld}` }));
  if (names.some(({ domain }) => isOwnDomain(domain))) return { ok: false, reason: 'invalid' };
  try {
    const free = await c.autodns.availability(names.map((n) => n.domain));
    return {
      ok: true,
      offers: names.map(({ tld, domain }) => ({
        domain,
        tld,
        available: free.get(domain) ?? false,
        price_cents: SITE_DOMAIN_TLD_PRICES[tld],
      })),
    };
  } catch (error: unknown) {
    if (error instanceof RegistrarUnavailableError) {
      return { ok: false, reason: 'registrar_unavailable' };
    }
    throw error;
  }
}

/** `anna.de` → `de` if we sell it and it is a name directly under the TLD; else null. */
export function sellableTld(domain: string): SiteDomainTld | null {
  const labels = domain.split('.');
  if (labels.length !== 2) return null;
  const tld = siteDomainTldSchema.safeParse(labels[1]);
  return tld.success ? tld.data : null;
}

export type PlaceOrderResult =
  | { ok: true; order: SiteDomainOrder; checkoutUrl: string }
  | {
      ok: false;
      reason:
        | 'disabled'
        | 'invalid'
        | 'own'
        | 'unavailable'
        | 'open_order'
        | 'has_domain'
        | 'registrar_unavailable';
    };

function publicBase(): string {
  return (env.WEB_BASE_URL ?? env.BASE_URL ?? '').replace(/\/$/, '');
}

/** Mollie cannot reach a local API; the background sync takes over there. */
function webhookUrl(): string | null {
  const base = (env.BASE_URL ?? '').replace(/\/$/, '');
  if (!base.startsWith('https://')) return null;
  return `${base}${MOLLIE_WEBHOOK_PATH}`;
}

export function toAutoDnsContact(owner: SiteDomainOwner) {
  return {
    type: owner.type === 'organization' ? ('ORG' as const) : ('PERSON' as const),
    fname: owner.first_name,
    lname: owner.last_name,
    ...(owner.organization ? { organization: owner.organization } : {}),
    address: [owner.street],
    pcode: owner.postal_code,
    city: owner.city,
    country: owner.country,
    email: owner.email,
    phone: owner.phone.replace(/[ ./-]/g, ''),
  };
}

export async function placeDomainOrder(input: {
  siteId: string;
  siteHandle: string;
  userId: string;
  domain: string;
  owner: SiteDomainOwner;
}): Promise<PlaceOrderResult> {
  const c = getClients();
  if (!c || !(await mayBuy(input.userId))) return { ok: false, reason: 'disabled' };
  const normalized = normalizeSiteHostname(input.domain);
  if (!normalized.ok) return { ok: false, reason: 'invalid' };
  const domain = normalized.hostname;
  const tld = sellableTld(domain);
  if (!tld) return { ok: false, reason: 'invalid' };
  if (isOwnDomain(domain)) return { ok: false, reason: 'own' };

  const current = await latestOrder(input.siteId);
  if (current && OPEN_STATUSES.includes(current.status)) return { ok: false, reason: 'open_order' };
  if ((await getSiteDomain(input.siteId)).domain) return { ok: false, reason: 'has_domain' };

  try {
    if (!(await c.autodns.availability([domain])).get(domain)) {
      return { ok: false, reason: 'unavailable' };
    }
    // The address goes to AutoDNS now and is never stored here; we keep only the handle id.
    const contactId = await c.autodns.createContact(toAutoDnsContact(input.owner));
    const price = SITE_DOMAIN_TLD_PRICES[tld];

    let row: SiteDomainOrderRow | undefined;
    try {
      [row] = await getDrizzleInstance()
        .insert(siteDomainOrders)
        .values({
          site_id: input.siteId,
          profile_id: input.userId,
          domain,
          price_cents: price,
          autodns_contact_id: contactId,
        })
        .returning();
    } catch (error: unknown) {
      if (isUniqueViolation(error)) return { ok: false, reason: 'unavailable' };
      throw error;
    }
    if (!row) throw new Error('domain order insert returned no row');

    const payment = await c.mollie.createPayment({
      amountCents: price,
      description: `Domain ${domain} für ein Jahr`,
      redirectUrl: `${publicBase()}/sites/${encodeURIComponent(input.siteHandle)}?domain=bestellt`,
      webhookUrl: webhookUrl(),
      metadata: { order_id: row.id },
    });
    if (!payment.checkoutUrl) throw new Error('Mollie returned no checkout link');
    const [updated] = await getDrizzleInstance()
      .update(siteDomainOrders)
      .set({
        mollie_payment_id: payment.id,
        checkout_url: payment.checkoutUrl,
        updated_at: new Date(),
      })
      .where(eq(siteDomainOrders.id, row.id))
      .returning();
    log.info(`order ${row.id}: ${domain} awaiting payment`);
    return { ok: true, order: toOrder(updated ?? row), checkoutUrl: payment.checkoutUrl };
  } catch (error: unknown) {
    if (error instanceof RegistrarUnavailableError) {
      return { ok: false, reason: 'registrar_unavailable' };
    }
    throw error;
  }
}

/** Moves the order only if nobody else moved it in between (webhook and worker race). */
async function transition(
  row: SiteDomainOrderRow,
  set: Partial<Pick<SiteDomainOrderRow, 'status' | 'problem' | 'error_detail' | 'expires_at'>>
): Promise<SiteDomainOrderRow | null> {
  const [updated] = await getDrizzleInstance()
    .update(siteDomainOrders)
    .set({ ...set, updated_at: new Date() })
    .where(and(eq(siteDomainOrders.id, row.id), eq(siteDomainOrders.status, row.status)))
    .returning();
  if (updated && updated.status !== row.status) {
    log.info(`order ${row.id} (${row.domain}): ${row.status} → ${updated.status}`);
  }
  return updated ?? null;
}

async function fail(
  c: { mollie: MollieClient },
  row: SiteDomainOrderRow,
  problem: 'taken' | 'registrar_error',
  detail: string
): Promise<void> {
  await transition(row, { status: 'failed', problem, error_detail: detail.slice(0, 2000) });
  if (problem === 'taken' && row.mollie_payment_id) {
    await c.mollie.refund(
      row.mollie_payment_id,
      row.price_cents,
      `Erstattung: ${row.domain} war vergeben`
    );
  }
}

async function register(
  c: { autodns: AutoDnsClient; mollie: MollieClient },
  row: SiteDomainOrderRow
): Promise<void> {
  // A retry after a crash: the domain may already be ours, and must not look „taken“ then.
  if (await c.autodns.domainInfo(row.domain)) {
    await transition(row, { status: 'registering' });
    return;
  }
  if (!(await c.autodns.availability([row.domain])).get(row.domain)) {
    await fail(c, row, 'taken', 'not available at registration time');
    return;
  }
  if (!row.site_id) {
    await fail(c, row, 'registrar_error', 'site was deleted after payment');
    return;
  }
  const connected = await setSiteDomain(row.site_id, row.domain);
  if (!connected.ok || !connected.response.domain) {
    await fail(
      c,
      row,
      'registrar_error',
      `connect failed: ${connected.ok ? 'no domain' : connected.reason}`
    );
    return;
  }
  const { domain, target_addresses: addresses } = connected.response;
  if (addresses.length === 0) {
    throw new RegistrarUnavailableError('target has no addresses, retry later');
  }
  await c.autodns.createZone(
    row.domain,
    buildZoneRecords(addresses, domain.verify_record_name, domain.verify_record_value, row.domain)
  );
  await c.autodns.createDomain(row.domain, row.autodns_contact_id);
  await transition(row, { status: 'registering' });
}

/** One step forward for an order; safe to call from the webhook and the worker alike. */
export async function syncDomainOrder(row: SiteDomainOrderRow): Promise<void> {
  const c = getClients();
  if (!c) return;
  let current: SiteDomainOrderRow | null = row;

  if (current.status === 'awaiting_payment') {
    if (!current.mollie_payment_id) return;
    const payment = await c.mollie.getPayment(current.mollie_payment_id);
    const next = statusAfterPayment(payment.status);
    if (!next) return;
    current = await transition(current, { status: next });
    if (!current || current.status !== 'paid') return;
  }

  if (current.status === 'paid') {
    try {
      await register(c, current);
    } catch (error: unknown) {
      if (error instanceof RegistrarUnavailableError) throw error; // stays `paid`, retried
      await fail(c, current, 'registrar_error', String(error));
      throw error;
    }
    return;
  }

  if (current.status === 'registering') {
    const info = await c.autodns.domainInfo(current.domain);
    if (!info?.active) return;
    const done = await transition(current, {
      status: 'active',
      expires_at: info.payable ? new Date(info.payable) : null,
    });
    if (done?.site_id) await checkSiteDomain(done.site_id);
  }
}

export async function syncOrderByPayment(paymentId: string): Promise<void> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(eq(siteDomainOrders.mollie_payment_id, paymentId))
    .limit(1);
  if (rows[0]) await syncDomainOrder(rows[0]);
}

// ── Background sync (master process) ────────────────────────────────────────

const SWEEP_INTERVAL_MS = 2 * 60 * 1000;
/** A `paid` order younger than this belongs to the webhook that is registering it right now. */
const PAID_GRACE_MS = 10 * 60 * 1000;
/** Mollie lets an open payment expire; after this we stop asking. */
const PAYMENT_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

export async function sweepDomainOrders(now: Date = new Date()): Promise<number> {
  if (!getClients()) return 0;
  const before = (ms: number) => new Date(now.getTime() - ms);
  const due = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(
      and(
        inArray(siteDomainOrders.status, OPEN_STATUSES),
        sql`(${siteDomainOrders.status} <> 'paid' OR ${siteDomainOrders.updated_at} < ${before(PAID_GRACE_MS)})`,
        sql`(${siteDomainOrders.status} <> 'awaiting_payment' OR ${siteDomainOrders.created_at} > ${before(PAYMENT_WINDOW_MS)})`
      )
    )
    .limit(50);
  for (const row of due) {
    try {
      await syncDomainOrder(row);
    } catch (error: unknown) {
      reportBackgroundError(error, { job: 'domain-order-sync', order: row.id });
    }
  }
  // Old unpaid orders: Mollie expired them long ago, so close them without asking.
  await getDrizzleInstance()
    .update(siteDomainOrders)
    .set({ status: 'cancelled', updated_at: now })
    .where(
      and(
        eq(siteDomainOrders.status, 'awaiting_payment'),
        lt(siteDomainOrders.created_at, before(PAYMENT_WINDOW_MS))
      )
    );
  return due.length;
}

const worker = createIntervalWorker({
  name: 'DomainOrderSync',
  intervalMs: SWEEP_INTERVAL_MS,
  initialDelayMs: 90 * 1000,
  tick: async () => {
    await sweepDomainOrders();
  },
});

export function startDomainOrderSync(): void {
  if (domainPurchaseEnabled()) worker.start();
}

/** The site's handle for the redirect after payment. */
export async function siteHandle(siteId: string): Promise<string | null> {
  const rows = await getPostgresInstance().query<{ subdomain: string }>(
    'SELECT subdomain FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [siteId]
  );
  return rows[0]?.subdomain ?? null;
}
