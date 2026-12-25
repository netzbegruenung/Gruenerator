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
 *
 * Geld ohne Domain bleibt nie liegen: scheitert eine bezahlte Bestellung, wird erstattet
 * (`refunded_at`, der Lauf versucht es bis dahin neu).
 *
 * Verlängerung: AutoDNS verlängert eine Domain von selbst und stellt sie uns in Rechnung. Deshalb
 * wird `RENEWAL_NOTICE_MS` vor `expires_at` (= `payable`, die nächste Abrechnung) eine
 * Verlängerung fällig (`site_domain_renewals`), die Person bekommt eine Benachrichtigung samt
 * E-Mail und bezahlt im Editor. Ohne Zahlung bis `pay_until` kündigen wir zum Ablauf.
 */
import { domainToUnicode } from 'node:url';

import {
  normalizeSiteHostname,
  SITE_DOMAIN_TLD_PRICES,
  type SiteDomainOffer,
  type SiteDomainOrder,
  type SiteDomainOrderStatus,
  type SiteDomainOwner,
  type SiteDomainPurchaseResponse,
  type SiteDomainRenewal,
  type SiteDomainTld,
  siteDomainTldSchema,
} from '@gruenerator/contracts';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';

import { env } from '../../config/env.js';
import {
  siteDomainOrders,
  type SiteDomainOrderRow,
  siteDomainRenewals,
  type SiteDomainRenewalRow,
} from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { createNotification } from '../notifications/NotificationService.js';
import {
  createMollieClient,
  type MollieClient,
  mollieConfigured,
  type MolliePaymentStatus,
  PaymentProviderUnavailableError,
} from '../payments/mollie.js';
import { isUniqueViolation } from '../trash/ownedRowTrash.js';

import {
  checkSiteDomain,
  customDomainTarget,
  getSiteDomain,
  isOwnDomain,
  removeSiteDomain,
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

const DAY_MS = 24 * 60 * 60 * 1000;
/** A registration that has not reached the account (or never became active) after this failed. */
const REGISTRATION_TIMEOUT_MS = 7 * DAY_MS;
/**
 * Lease for the registration: only the process that atomically sets `registration_started_at`
 * runs the external AutoDNS calls, so parallel webhooks cannot register twice. After a crash
 * the lease expires and the next run resumes.
 */
const REGISTRATION_LEASE_MS = 5 * 60 * 1000;
/** Grace before the sweep re-creates a payment whose id never reached the row (crash). */
const PAYMENT_CREATE_GRACE_MS = 60 * 1000;
/** An active domain without `payable` is re-checked at most this often. */
const PAYABLE_RECHECK_MS = 6 * 60 * 60 * 1000;
/** An active domain without a billing date for longer than this raises an alarm. */
const MISSING_PAYABLE_ALARM_MS = 7 * DAY_MS;

/** Stable Mollie idempotency keys: one logical payment per order/renewal, retries included. */
const orderIdempotencyKey = (orderId: string) => `site-domain-order:${orderId}`;
const renewalIdempotencyKey = (renewalId: string) => `site-domain-renewal:${renewalId}`;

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

/** `xn--grne-anna-…de` → `grüne-anna.de`; registriert wird immer die ASCII-Form. */
export function displayDomain(domain: string): string {
  return domainToUnicode(domain) || domain;
}

function toRenewal(row: SiteDomainRenewalRow): SiteDomainRenewal {
  return {
    status: row.status,
    price_cents: row.price_cents,
    pay_until: row.pay_until.toISOString(),
    period_end: row.period_end.toISOString(),
  };
}

function toOrder(row: SiteDomainOrderRow, renewal: SiteDomainRenewalRow | null): SiteDomainOrder {
  return {
    id: row.id,
    domain: row.domain,
    display_domain: displayDomain(row.domain),
    status: row.status,
    problem: row.problem,
    price_cents: row.price_cents,
    checkout_url: row.status === 'awaiting_payment' ? row.checkout_url : null,
    expires_at: row.expires_at?.toISOString() ?? null,
    renewal: renewal && row.status === 'active' ? toRenewal(renewal) : null,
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

/** The renewal of the order's current period, once it is due. */
async function currentRenewal(order: SiteDomainOrderRow): Promise<SiteDomainRenewalRow | null> {
  if (!order.expires_at) return null;
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainRenewals)
    .where(
      and(
        eq(siteDomainRenewals.order_id, order.id),
        eq(siteDomainRenewals.period_end, order.expires_at)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * `enabled` says whether a new domain can be bought; a bought one is shown (and can be renewed or
 * moved) whenever the feature is configured, even for someone the admin gate keeps from buying.
 */
export async function getDomainPurchase(
  siteId: string,
  userId: string
): Promise<SiteDomainPurchaseResponse> {
  const enabled = await mayBuy(userId);
  const order = domainPurchaseEnabled() ? await latestOrder(siteId) : null;
  return {
    enabled,
    order: order ? toOrder(order, await currentRenewal(order)) : null,
  };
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
        display_domain: displayDomain(domain),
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
        | 'registrar_unavailable'
        | 'payment_unavailable';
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
      if (isUniqueViolation(error)) {
        // Entweder läuft für diesen Namen schon eine Bestellung, oder für die Website schon eine
        // andere (parallele Requests schaffen die Vorabprüfung beide; der Index fängt sie ein).
        const current = await latestOrder(input.siteId);
        if (current && OPEN_STATUSES.includes(current.status)) {
          return { ok: false, reason: 'open_order' };
        }
        return { ok: false, reason: 'unavailable' };
      }
      throw error;
    }
    if (!row) throw new Error('domain order insert returned no row');

    let payment: { id: string; checkoutUrl: string };
    try {
      const created = await c.mollie.createPayment({
        amountCents: price,
        description: `Domain ${displayDomain(domain)} für ein Jahr`,
        redirectUrl: `${publicBase()}/sites/${encodeURIComponent(input.siteHandle)}?domain=bestellt`,
        webhookUrl: webhookUrl(),
        metadata: { order_id: row.id },
        idempotencyKey: orderIdempotencyKey(row.id),
      });
      if (!created.checkoutUrl) throw new Error('Mollie returned no checkout link');
      payment = { id: created.id, checkoutUrl: created.checkoutUrl };
    } catch (error: unknown) {
      // Without a payment the row would block the name and the site until the sweep closes it.
      await transition(row, {
        status: 'cancelled',
        error_detail: `payment create failed: ${String(error)}`.slice(0, 2000),
      });
      if (error instanceof PaymentProviderUnavailableError) {
        return { ok: false, reason: 'payment_unavailable' };
      }
      throw error;
    }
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
    return { ok: true, order: toOrder(updated ?? row, null), checkoutUrl: payment.checkoutUrl };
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
  set: Partial<
    Pick<
      SiteDomainOrderRow,
      | 'status'
      | 'problem'
      | 'error_detail'
      | 'expires_at'
      | 'refunded_at'
      | 'mollie_payment_id'
      | 'checkout_url'
    >
  >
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

/**
 * A paid order that will not become a domain: refund, and let go of the `site_domains` row
 * `register` may have created (it would never turn active and block a new order).
 */
async function fail(
  c: { mollie: MollieClient },
  row: SiteDomainOrderRow,
  problem: 'taken' | 'registrar_error',
  detail: string
): Promise<void> {
  const failed = await transition(row, {
    status: 'failed',
    problem,
    error_detail: detail.slice(0, 2000),
  });
  if (!failed) return; // moved on elsewhere in between
  if (failed.site_id && (await getSiteDomain(failed.site_id)).domain?.hostname === failed.domain) {
    await removeSiteDomain(failed.site_id);
  }
  await refundOrder(c, failed);
}

async function refundOrder(c: { mollie: MollieClient }, row: SiteDomainOrderRow): Promise<void> {
  if (!row.mollie_payment_id || row.refunded_at) return;
  const why = row.problem === 'taken' ? 'war schon vergeben' : 'konnte nicht registriert werden';
  await c.mollie.refund(
    row.mollie_payment_id,
    row.price_cents,
    `Erstattung: ${displayDomain(row.domain)} ${why}`
  );
  await transition(row, { refunded_at: new Date() });
  log.info(`order ${row.id} (${row.domain}): refunded`);
}

/**
 * Reserves the registration for this process: the update only succeeds for the caller that
 * sets the lease first, so two webhooks (or webhook + worker) cannot both run the external
 * calls — the second would fail and refund a domain the first is still registering.
 * After a crash the lease expires and the next run resumes (see `register`).
 */
async function claimRegistration(row: SiteDomainOrderRow): Promise<SiteDomainOrderRow | null> {
  const [claimed] = await getDrizzleInstance()
    .update(siteDomainOrders)
    .set({ registration_started_at: new Date(), updated_at: new Date() })
    .where(
      and(
        eq(siteDomainOrders.id, row.id),
        eq(siteDomainOrders.status, 'paid'),
        or(
          isNull(siteDomainOrders.registration_started_at),
          lt(siteDomainOrders.registration_started_at, new Date(Date.now() - REGISTRATION_LEASE_MS))
        )
      )
    )
    .returning();
  return claimed ?? null;
}

async function register(
  c: { autodns: AutoDnsClient; mollie: MollieClient },
  row: SiteDomainOrderRow
): Promise<void> {
  const claimed = await claimRegistration(row);
  if (!claimed) return; // another process holds the lease
  row = claimed;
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

/**
 * The process died between creating the payment and storing its id: ask Mollie again with the
 * same idempotency key, so the customer's open checkout is recovered, never duplicated.
 */
async function recoverPayment(
  c: { mollie: MollieClient },
  row: SiteDomainOrderRow
): Promise<SiteDomainOrderRow | null> {
  const handle = row.site_id ? await siteHandle(row.site_id) : null;
  const created = await c.mollie.createPayment({
    amountCents: row.price_cents,
    description: `Domain ${displayDomain(row.domain)} für ein Jahr`,
    redirectUrl: `${publicBase()}/sites/${encodeURIComponent(handle ?? '')}?domain=bestellt`,
    webhookUrl: webhookUrl(),
    metadata: { order_id: row.id },
    idempotencyKey: orderIdempotencyKey(row.id),
  });
  if (!created.checkoutUrl) return null;
  const stored = await transition(row, {
    status: 'awaiting_payment',
    mollie_payment_id: created.id,
    checkout_url: created.checkoutUrl,
  });
  if (stored) return stored;
  // Lost the race: another process stored a payment id in between, use that row.
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(eq(siteDomainOrders.id, row.id))
    .limit(1);
  return rows[0] ?? null;
}

/** One step forward for an order; safe to call from the webhook and the worker alike. */
export async function syncDomainOrder(row: SiteDomainOrderRow): Promise<void> {
  const c = getClients();
  if (!c) return;
  let current: SiteDomainOrderRow | null = row;

  if (current.status === 'awaiting_payment') {
    if (!current.mollie_payment_id) {
      if (current.created_at.getTime() < Date.now() - PAYMENT_CREATE_GRACE_MS) {
        current = await recoverPayment(c, current);
      }
      if (!current?.mollie_payment_id) return;
    }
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
    if (!info?.active) {
      // Not there yet, or never became active. After the timeout the money goes back instead
      // of the order hanging in `registering` forever.
      if (current.updated_at.getTime() < Date.now() - REGISTRATION_TIMEOUT_MS) {
        await fail(
          c,
          current,
          'registrar_error',
          info
            ? 'domain never became active after registration'
            : 'domain did not show up after registration'
        );
      }
      return;
    }
    const done = await transition(current, {
      status: 'active',
      expires_at: info.payable ? new Date(info.payable) : null,
    });
    if (done?.site_id) await checkSiteDomain(done.site_id);
  }
}

/** The Mollie webhook: the payment of an order or of a renewal. */
export async function syncOrderByPayment(paymentId: string): Promise<void> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(eq(siteDomainOrders.mollie_payment_id, paymentId))
    .limit(1);
  if (rows[0]) {
    await syncDomainOrder(rows[0]);
    return;
  }
  const renewals = await getDrizzleInstance()
    .select()
    .from(siteDomainRenewals)
    .where(eq(siteDomainRenewals.mollie_payment_id, paymentId))
    .limit(1);
  const c = getClients();
  if (renewals[0] && c) await syncRenewalPayment(c, renewals[0]);
}

// ── Renewal ─────────────────────────────────────────────────────────────────

/** A renewal falls due this long before the next billing at AutoDNS. */
export const RENEWAL_NOTICE_MS = 42 * DAY_MS;
/** Paid by then, or we cancel at expiry; leaves AutoDNS time before it bills. */
export const RENEWAL_CUTOFF_MS = 14 * DAY_MS;
/** A second notice this long before the cutoff. */
export const RENEWAL_REMINDER_MS = 7 * DAY_MS;
/** After the billing day, ask AutoDNS at most this often whether it renewed or deleted. */
const AFTER_EXPIRY_CHECK_MS = 6 * 60 * 60 * 1000;

const dateDe = (date: Date) =>
  date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
const euroDe = (cents: number) =>
  (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

async function notifyRenewal(order: SiteDomainOrderRow, title: string, body: string) {
  if (!order.profile_id) {
    log.warn(`order ${order.id} (${order.domain}): no profile left to tell: ${title}`);
    return;
  }
  const handle = order.site_id ? await siteHandle(order.site_id) : null;
  await createNotification({
    userId: order.profile_id,
    type: 'site_domain_renewal',
    title,
    body,
    actionUrl: handle ? `/sites/${encodeURIComponent(handle)}?domain=verlaengern` : '/sites',
    groupKey: `site-domain-renewal:${order.id}`,
    metadata: { orderId: order.id },
  });
}

async function moveRenewal(
  row: SiteDomainRenewalRow,
  set: Partial<
    Pick<SiteDomainRenewalRow, 'status' | 'mollie_payment_id' | 'reminded_at' | 'refunded_at'>
  >,
  opts?: {
    /** Only reserve if no payment id is stored yet (parallel renewal requests). */
    requireUnreserved?: boolean;
  }
): Promise<SiteDomainRenewalRow | null> {
  const conditions = [eq(siteDomainRenewals.id, row.id), eq(siteDomainRenewals.status, row.status)];
  if (opts?.requireUnreserved) conditions.push(isNull(siteDomainRenewals.mollie_payment_id));
  const [updated] = await getDrizzleInstance()
    .update(siteDomainRenewals)
    .set({ ...set, updated_at: new Date() })
    .where(and(...conditions))
    .returning();
  return updated ?? null;
}

async function renewalById(id: string): Promise<SiteDomainRenewalRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainRenewals)
    .where(eq(siteDomainRenewals.id, id))
    .limit(1);
  return rows[0] ?? null;
}

async function orderOf(renewal: SiteDomainRenewalRow): Promise<SiteDomainOrderRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(eq(siteDomainOrders.id, renewal.order_id))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Reads the renewal's payment: paid while due → `paid`; paid after we cancelled → refund.
 * Answers the renewal as it stands afterwards.
 */
async function syncRenewalPayment(
  c: { mollie: MollieClient },
  renewal: SiteDomainRenewalRow
): Promise<SiteDomainRenewalRow> {
  if (!renewal.mollie_payment_id || renewal.status === 'paid' || renewal.refunded_at) {
    return renewal;
  }
  const payment = await c.mollie.getPayment(renewal.mollie_payment_id);
  if (payment.status !== 'paid') return renewal;
  const order = await orderOf(renewal);
  const name = order ? displayDomain(order.domain) : 'die Domain';
  if (renewal.status === 'due') {
    const paid = await moveRenewal(renewal, { status: 'paid' });
    if (paid) log.info(`renewal ${renewal.id} (${name}): paid`);
    return paid ?? renewal;
  }
  // `lapsed`: the money came after we cancelled.
  await c.mollie.refund(
    renewal.mollie_payment_id,
    renewal.price_cents,
    `Erstattung: Verlängerung von ${name} kam nach der Frist`
  );
  const refunded = await moveRenewal(renewal, { refunded_at: new Date() });
  if (order) {
    await notifyRenewal(
      order,
      `Zahlung für ${name} erstattet`,
      `Deine Zahlung kam nach der Frist an, die Domain war schon gekündigt. Du bekommst ${euroDe(renewal.price_cents)} zurück.`
    );
  }
  return refunded ?? renewal;
}

/** One step of upkeep for an active order whose billing date is near or past. */
async function upkeep(
  c: { autodns: AutoDnsClient; mollie: MollieClient },
  order: SiteDomainOrderRow,
  now: Date
): Promise<void> {
  const expiresAt = order.expires_at;
  if (!expiresAt) return;
  const name = displayDomain(order.domain);

  if (expiresAt <= now) {
    // Billing day passed: renewed (payable moved on) or gone (lapsed, or moved away).
    if (now.getTime() - order.updated_at.getTime() < AFTER_EXPIRY_CHECK_MS) return;
    const info = await c.autodns.domainInfo(order.domain);
    if (!info) {
      await transition(order, { status: 'ended' });
      return;
    }
    const payable = info.payable ? new Date(info.payable) : null;
    // Unchanged still touches `updated_at`, which spaces out the next look.
    await transition(order, payable && payable > expiresAt ? { expires_at: payable } : {});
    return;
  }

  // Moved to another provider before its term ended: nothing left to renew or cancel here.
  const endIfMovedAway = async (): Promise<boolean> => {
    if (await c.autodns.domainInfo(order.domain)) return false;
    await transition(order, { status: 'ended' });
    return true;
  };

  let renewal = await currentRenewal(order);
  if (!renewal) {
    if (await endIfMovedAway()) return;
    const tld = sellableTld(order.domain);
    const [created] = await getDrizzleInstance()
      .insert(siteDomainRenewals)
      .values({
        order_id: order.id,
        period_end: expiresAt,
        pay_until: new Date(expiresAt.getTime() - RENEWAL_CUTOFF_MS),
        price_cents: tld ? SITE_DOMAIN_TLD_PRICES[tld] : order.price_cents,
      })
      .onConflictDoNothing()
      .returning();
    if (!created) return;
    await notifyRenewal(
      order,
      `${name} verlängern`,
      `Deine Domain ist bis ${dateDe(expiresAt)} bezahlt. Verlängere sie bis ${dateDe(created.pay_until)} für ${euroDe(created.price_cents)} um ein Jahr, sonst wird sie gekündigt.`
    );
    return;
  }

  if (renewal.status !== 'due') return;
  renewal = await syncRenewalPayment(c, renewal);
  if (renewal.status !== 'due') return;

  if (now >= renewal.pay_until) {
    if (await endIfMovedAway()) return;
    // Mark first, then cancel: a payment landing in between is refunded, never kept for a
    // domain we cancelled.
    const lapsed = await moveRenewal(renewal, { status: 'lapsed' });
    if (!lapsed) return;
    try {
      await c.autodns.cancelAtExpiry(order.domain);
    } catch (error: unknown) {
      await moveRenewal(lapsed, { status: 'due' });
      throw error;
    }
    log.info(`order ${order.id} (${order.domain}): not renewed, cancelled at expiry`);
    await notifyRenewal(
      order,
      `${name} wird gekündigt`,
      `Die Verlängerung wurde nicht rechtzeitig bezahlt. Die Domain läuft am ${dateDe(expiresAt)} aus, danach ist deine Website nur noch unter ihrer Grünerator-Adresse erreichbar.`
    );
    return;
  }

  if (!renewal.reminded_at && now.getTime() >= renewal.pay_until.getTime() - RENEWAL_REMINDER_MS) {
    const reminded = await moveRenewal(renewal, { reminded_at: now });
    if (!reminded) return;
    await notifyRenewal(
      order,
      `Erinnerung: ${name} verlängern`,
      `Bitte bezahle die Verlängerung bis ${dateDe(renewal.pay_until)} (${euroDe(renewal.price_cents)}). Danach wird die Domain zum ${dateDe(expiresAt)} gekündigt.`
    );
  }
}

export type RenewResult =
  | { ok: true; checkoutUrl: string }
  | {
      ok: false;
      reason:
        'disabled' | 'no_domain' | 'no_renewal_due' | 'payment_pending' | 'payment_unavailable';
    };

/** The person pays the due renewal; an open checkout is handed out again, not doubled. */
export async function renewDomain(siteId: string, now: Date = new Date()): Promise<RenewResult> {
  const c = getClients();
  if (!c) return { ok: false, reason: 'disabled' };
  const order = await latestOrder(siteId);
  if (!order || order.status !== 'active') return { ok: false, reason: 'no_domain' };
  let renewal = await currentRenewal(order);
  if (!renewal || now >= renewal.pay_until) return { ok: false, reason: 'no_renewal_due' };
  try {
    if (renewal.mollie_payment_id) {
      const existing = await c.mollie.getPayment(renewal.mollie_payment_id);
      if (existing.status === 'open' && existing.checkoutUrl) {
        return { ok: true, checkoutUrl: existing.checkoutUrl };
      }
      // A started bank transfer may still arrive; a second payment could be paid twice.
      if (existing.status === 'pending' || existing.status === 'authorized') {
        return { ok: false, reason: 'payment_pending' };
      }
      renewal = await syncRenewalPayment(c, renewal);
    }
    if (renewal.status !== 'due') return { ok: false, reason: 'no_renewal_due' };

    const handle = order.site_id ? await siteHandle(order.site_id) : null;
    // Stable idempotency key: parallel clicks (or a retry after a crash) get the same
    // payment from Mollie, never a second payable checkout.
    const created = await c.mollie.createPayment({
      amountCents: renewal.price_cents,
      description: `Domain ${displayDomain(order.domain)}: Verlängerung um ein Jahr`,
      redirectUrl: `${publicBase()}/sites/${encodeURIComponent(handle ?? '')}?domain=verlaengert`,
      webhookUrl: webhookUrl(),
      metadata: { renewal_id: renewal.id },
      idempotencyKey: renewalIdempotencyKey(renewal.id),
    });
    if (!created.checkoutUrl) throw new Error('Mollie returned no checkout link');
    // Reserve atomically: only the first request stores its payment id on the renewal.
    const stored = await moveRenewal(
      renewal,
      { mollie_payment_id: created.id },
      { requireUnreserved: true }
    );
    if (!stored) {
      // A parallel request won the reservation; hand out its checkout instead of a second one.
      const fresh = await renewalById(renewal.id);
      if (fresh?.mollie_payment_id) {
        const existing = await c.mollie.getPayment(fresh.mollie_payment_id);
        if (existing.status === 'open' && existing.checkoutUrl) {
          return { ok: true, checkoutUrl: existing.checkoutUrl };
        }
        if (existing.status === 'pending' || existing.status === 'authorized') {
          return { ok: false, reason: 'payment_pending' };
        }
      }
      return { ok: false, reason: 'no_renewal_due' };
    }
    return { ok: true, checkoutUrl: created.checkoutUrl };
  } catch (error: unknown) {
    if (error instanceof PaymentProviderUnavailableError) {
      return { ok: false, reason: 'payment_unavailable' };
    }
    throw error;
  }
}

export type AuthCodeResult =
  | { ok: true; authCode: string }
  | { ok: false; reason: 'disabled' | 'no_domain' | 'registrar_unavailable' };

/**
 * The code for moving the bought domain to another provider. Billing stays as it is: once the
 * move is done the domain leaves the account and the order ends (`upkeep`); until then the
 * renewal is due as usual.
 */
export async function domainAuthCode(siteId: string): Promise<AuthCodeResult> {
  const c = getClients();
  if (!c) return { ok: false, reason: 'disabled' };
  const order = await latestOrder(siteId);
  if (!order || order.status !== 'active') return { ok: false, reason: 'no_domain' };
  try {
    const authCode = await c.autodns.createAuthCode(order.domain);
    log.info(`order ${order.id} (${order.domain}): auth code handed out`);
    return { ok: true, authCode };
  } catch (error: unknown) {
    if (error instanceof RegistrarUnavailableError) {
      return { ok: false, reason: 'registrar_unavailable' };
    }
    throw error;
  }
}

// ── Background sync (master process) ────────────────────────────────────────

const SWEEP_INTERVAL_MS = 2 * 60 * 1000;
/** A `paid` order younger than this belongs to the webhook that is registering it right now. */
const PAID_GRACE_MS = 10 * 60 * 1000;

export async function sweepDomainOrders(now: Date = new Date()): Promise<number> {
  if (!getClients()) return 0;
  const before = (ms: number) => new Date(now.getTime() - ms);
  // Every open order is synced — `awaiting_payment` included, no matter how old: Mollie keeps
  // e.g. bank transfers open for up to 12–14 days, so an order is only closed on a confirmed
  // terminal Mollie status (`syncDomainOrder` asks Mollie), never on age alone.
  const due = await getDrizzleInstance()
    .select()
    .from(siteDomainOrders)
    .where(
      and(
        inArray(siteDomainOrders.status, OPEN_STATUSES),
        sql`(${siteDomainOrders.status} <> 'paid' OR ${siteDomainOrders.updated_at} < ${before(PAID_GRACE_MS)})`
      )
    )
    .orderBy(siteDomainOrders.created_at)
    .limit(50);
  for (const row of due) {
    try {
      await syncDomainOrder(row);
    } catch (error: unknown) {
      reportBackgroundError(error, { job: 'domain-order-sync', order: row.id });
    }
  }
  await sweepRenewalsAndRefunds(now);
  return due.length;
}

/**
 * An active order whose `payable` was missing: ask AutoDNS again (throttled by `updated_at`,
 * which nothing else touches while `expires_at` is NULL). When the billing date stays missing,
 * AutoDNS would keep billing yearly without us ever renewing or cancelling — so alarm.
 */
async function recheckPayable(
  c: { autodns: AutoDnsClient },
  order: SiteDomainOrderRow,
  now: Date
): Promise<void> {
  if (now.getTime() - order.updated_at.getTime() < PAYABLE_RECHECK_MS) return;
  const info = await c.autodns.domainInfo(order.domain);
  if (!info) {
    await transition(order, { status: 'ended' });
    return;
  }
  if (info.payable) {
    await transition(order, { expires_at: new Date(info.payable) });
    return;
  }
  // Space out the next look.
  await transition(order, {});
  if (now.getTime() - order.created_at.getTime() > MISSING_PAYABLE_ALARM_MS) {
    const error = new Error(
      `order ${order.id} (${order.domain}): active without payable for over ${Math.round(MISSING_PAYABLE_ALARM_MS / DAY_MS)} days, AutoDNS keeps billing but no renewal is ever due`
    );
    log.error(error.message);
    reportBackgroundError(error, { job: 'domain-payable-missing', order: order.id });
  }
}

/** Refunds that did not go through yet, and the yearly renewal of active domains. */
async function sweepRenewalsAndRefunds(now: Date): Promise<void> {
  const c = getClients();
  if (!c) return;
  const db = getDrizzleInstance();
  const since = new Date(now.getTime() - 60 * DAY_MS);
  const jobs: Array<{ id: string; run: () => Promise<unknown> }> = [];

  const unrefunded = await db
    .select()
    .from(siteDomainOrders)
    .where(
      and(
        eq(siteDomainOrders.status, 'failed'),
        isNotNull(siteDomainOrders.mollie_payment_id),
        isNull(siteDomainOrders.refunded_at),
        gt(siteDomainOrders.updated_at, since)
      )
    )
    .limit(50);
  for (const row of unrefunded) jobs.push({ id: row.id, run: () => refundOrder(c, row) });

  const lateRenewals = await db
    .select()
    .from(siteDomainRenewals)
    .where(
      and(
        eq(siteDomainRenewals.status, 'lapsed'),
        isNotNull(siteDomainRenewals.mollie_payment_id),
        isNull(siteDomainRenewals.refunded_at),
        gt(siteDomainRenewals.pay_until, since)
      )
    )
    .limit(50);
  for (const row of lateRenewals) jobs.push({ id: row.id, run: () => syncRenewalPayment(c, row) });

  const nearExpiry = await db
    .select()
    .from(siteDomainOrders)
    .where(
      and(
        eq(siteDomainOrders.status, 'active'),
        lte(siteDomainOrders.expires_at, new Date(now.getTime() + RENEWAL_NOTICE_MS))
      )
    )
    .limit(100);
  for (const row of nearExpiry) jobs.push({ id: row.id, run: () => upkeep(c, row, now) });

  // Active without a billing date (`payable` was missing at registration): the renewal query
  // above never sees `expires_at IS NULL`, so reload it here regularly.
  const withoutPayable = await db
    .select()
    .from(siteDomainOrders)
    .where(and(eq(siteDomainOrders.status, 'active'), isNull(siteDomainOrders.expires_at)))
    .limit(100);
  for (const row of withoutPayable) {
    jobs.push({ id: row.id, run: () => recheckPayable(c, row, now) });
  }

  for (const job of jobs) {
    try {
      await job.run();
    } catch (error: unknown) {
      reportBackgroundError(error, { job: 'domain-renewal', row: job.id });
    }
  }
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
