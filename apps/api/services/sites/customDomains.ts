/**
 * Eigene Domain einer Website: eintragen, per DNS nachweisen, regelmäßig nachprüfen.
 *
 * States: `pending` until the first passing check, then `active`; an active domain whose token or
 * records disappear becomes `failed` and stops being served (and gets no certificate), so a domain
 * that changed hands is not answered for the old Website. A `dns_error` (timeout, SERVFAIL) never
 * changes the state. Certificates come from a timer on the host that reads `listCertifiedHosts`.
 */
import { randomBytes } from 'node:crypto';
import { promises as dns } from 'node:dns';

import {
  normalizeSiteHostname,
  type SiteDomain,
  type SiteDomainResponse,
  siteHostnameAlias,
} from '@gruenerator/contracts';
import { and, eq, lt, or, sql } from 'drizzle-orm';

import { env } from '../../config/env.js';
import { siteDomains, type SiteDomainRow } from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { isUniqueViolation } from '../trash/ownedRowTrash.js';

import {
  checkDomainDns,
  type DnsResolver,
  type DomainDnsResult,
  verifyRecordName,
  verifyRecordValue,
} from './customDomainDns.js';
import { ACTIVE_CUSTOM_HOSTS_SQL, refreshCustomHosts } from './customDomainHosts.js';

const log = createLogger('customDomains');

export function customDomainTarget(): string | null {
  return env.SITES_HOST && env.SITES_CUSTOM_DOMAIN_TARGET ? env.SITES_CUSTOM_DOMAIN_TARGET : null;
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Our own names: a Website must not answer on them (nor on any name below them). */
function ownDomains(): string[] {
  return [
    env.SITES_HOST,
    env.SITES_CUSTOM_DOMAIN_TARGET,
    env.PRIMARY_DOMAIN,
    hostOf(env.BASE_URL),
    hostOf(env.WEB_BASE_URL),
    hostOf(env.AUTH_BASE_URL),
  ].filter((d): d is string => Boolean(d));
}

export function isOwnDomain(hostname: string): boolean {
  const bare = hostname.replace(/^www\./, '');
  return ownDomains().some((own) => {
    const ownBare = own.replace(/^www\./, '');
    return bare === ownBare || bare.endsWith(`.${ownBare}`) || ownBare.endsWith(`.${bare}`);
  });
}

function toSiteDomain(row: SiteDomainRow): SiteDomain {
  return {
    hostname: row.hostname,
    alias_hostname: siteHostnameAlias(row.hostname),
    alias_active: row.alias_active,
    status: row.status,
    problem: row.problem,
    verify_record_name: verifyRecordName(row.hostname),
    verify_record_value: verifyRecordValue(row.verify_token),
    verified_at: row.verified_at?.toISOString() ?? null,
    last_checked_at: row.last_checked_at?.toISOString() ?? null,
  };
}

async function loadRow(siteId: string): Promise<SiteDomainRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteDomains)
    .where(eq(siteDomains.site_id, siteId))
    .limit(1);
  return rows[0] ?? null;
}

async function addressesOf(target: string): Promise<string[]> {
  const settle = (p: Promise<string[]>) => p.catch(() => [] as string[]);
  const [v4, v6] = await Promise.all([settle(dns.resolve4(target)), settle(dns.resolve6(target))]);
  return [...v4, ...v6];
}

async function respond(row: SiteDomainRow | null): Promise<SiteDomainResponse> {
  const target = customDomainTarget();
  return {
    domain: row ? toSiteDomain(row) : null,
    target,
    target_addresses: target ? await addressesOf(target) : [],
  };
}

export async function getSiteDomain(siteId: string): Promise<SiteDomainResponse> {
  return respond(await loadRow(siteId));
}

/** Next state after a check; exported for the tests. */
export function nextDomainState(
  row: Pick<SiteDomainRow, 'status' | 'verified_at' | 'alias_active'>,
  result: DomainDnsResult,
  now: Date
): Pick<SiteDomainRow, 'status' | 'problem' | 'alias_active' | 'verified_at' | 'last_checked_at'> {
  if (result.ok) {
    return {
      status: 'active',
      problem: null,
      alias_active: result.aliasActive,
      verified_at: row.status === 'active' && row.verified_at ? row.verified_at : now,
      last_checked_at: now,
    };
  }
  const status =
    result.problem === 'dns_error' || row.status !== 'active' ? row.status : ('failed' as const);
  return {
    status,
    problem: result.problem,
    alias_active: status === 'active' ? row.alias_active : false,
    verified_at: row.verified_at,
    last_checked_at: now,
  };
}

async function runCheck(
  row: SiteDomainRow,
  target: string,
  resolver?: DnsResolver
): Promise<SiteDomainRow> {
  const result = await checkDomainDns(row.hostname, row.verify_token, target, resolver);
  const next = nextDomainState(row, result, new Date());
  // The hostname guard keeps a check that raced a domain change from writing onto the new name.
  const write = (values: typeof next) =>
    getDrizzleInstance()
      .update(siteDomains)
      .set(values)
      .where(and(eq(siteDomains.site_id, row.site_id), eq(siteDomains.hostname, row.hostname)))
      .returning();
  let updated: SiteDomainRow | undefined;
  try {
    [updated] = await write(next);
  } catch (error: unknown) {
    // The records are right, but the name is active on another Website (unique among active).
    if (!isUniqueViolation(error)) throw error;
    [updated] = await write({
      ...next,
      status: row.status,
      problem: 'in_use',
      alias_active: false,
    });
  }
  if (updated && updated.status !== row.status) {
    log.info(`${row.hostname}: ${row.status} → ${updated.status}`);
    await refreshCustomHosts();
  }
  return updated ?? row;
}

const bareName = (hostname: string) => hostname.replace(/^www\./, '');

async function isActiveElsewhere(siteId: string, hostname: string): Promise<boolean> {
  const rows = await getDrizzleInstance()
    .select({ site_id: siteDomains.site_id })
    .from(siteDomains)
    .where(
      and(
        eq(siteDomains.status, 'active'),
        sql`regexp_replace(${siteDomains.hostname}, '^www\\.', '') = ${bareName(hostname)}`,
        sql`${siteDomains.site_id} <> ${siteId}`
      )
    )
    .limit(1);
  return rows.length > 0;
}

export type SetSiteDomainResult =
  | { ok: true; response: SiteDomainResponse }
  | { ok: false; reason: 'invalid' | 'own' | 'taken' | 'disabled' };

export async function setSiteDomain(siteId: string, input: string): Promise<SetSiteDomainResult> {
  const target = customDomainTarget();
  if (!target) return { ok: false, reason: 'disabled' };
  const normalized = normalizeSiteHostname(input);
  if (!normalized.ok) return { ok: false, reason: 'invalid' };
  const { hostname } = normalized;
  if (isOwnDomain(hostname)) return { ok: false, reason: 'own' };

  let row = await loadRow(siteId);
  if (row?.hostname !== hostname) {
    // Only a proven (active) domain holds its name; an unproven claim never locks it.
    if (await isActiveElsewhere(siteId, hostname)) return { ok: false, reason: 'taken' };
    const fresh = {
      hostname,
      verify_token: randomBytes(16).toString('base64url'),
      status: 'pending' as const,
      problem: null,
      alias_active: false,
      created_at: new Date(),
      verified_at: null,
      last_checked_at: null,
    };
    [row] = await getDrizzleInstance()
      .insert(siteDomains)
      .values({ site_id: siteId, ...fresh })
      .onConflictDoUpdate({ target: siteDomains.site_id, set: fresh })
      .returning();
    await refreshCustomHosts();
  }
  if (!row) throw new Error('site domain upsert returned no row');
  return { ok: true, response: await respond(await runCheck(row, target)) };
}

export async function checkSiteDomain(
  siteId: string
): Promise<SiteDomainResponse | 'not_found' | 'disabled'> {
  const target = customDomainTarget();
  if (!target) return 'disabled';
  const row = await loadRow(siteId);
  if (!row) return 'not_found';
  return respond(await runCheck(row, target));
}

export async function removeSiteDomain(siteId: string): Promise<boolean> {
  const removed = await getDrizzleInstance()
    .delete(siteDomains)
    .where(eq(siteDomains.site_id, siteId))
    .returning({ site_id: siteDomains.site_id });
  if (removed.length > 0) await refreshCustomHosts();
  return removed.length > 0;
}

/**
 * Every name the host needs a certificate and a server block for: the active domains of live,
 * published Websites, plus their alias once it points at us too. Read by the timer on the host
 * (Salt), which fetches certificates with certbot and drops names that left the list.
 */
export async function listCertifiedHosts(): Promise<string[]> {
  const rows = await getPostgresInstance().query<{ hostname: string; alias_active: boolean }>(
    `${ACTIVE_CUSTOM_HOSTS_SQL} ORDER BY d.hostname`
  );
  return rows.flatMap((row) =>
    row.alias_active ? [row.hostname, siteHostnameAlias(row.hostname)] : [row.hostname]
  );
}

// ── Background re-check (master process) ────────────────────────────────────

const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const SWEEP_BATCH = 100;
/** A pending domain is checked automatically for a week; after that only on „Prüfen“. */
const PENDING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RECHECK_MS = { pending: 5 * 60 * 1000, failed: 60 * 60 * 1000, active: 24 * 60 * 60 * 1000 };

export async function sweepCustomDomains(now: Date = new Date()): Promise<number> {
  const target = customDomainTarget();
  if (!target) return 0;
  const before = (ms: number) => new Date(now.getTime() - ms);
  const notCheckedSince = (ms: number) =>
    or(sql`${siteDomains.last_checked_at} IS NULL`, lt(siteDomains.last_checked_at, before(ms)));
  const due = await getDrizzleInstance()
    .select()
    .from(siteDomains)
    .where(
      or(
        and(
          eq(siteDomains.status, 'pending'),
          sql`${siteDomains.created_at} > ${before(PENDING_WINDOW_MS)}`,
          notCheckedSince(RECHECK_MS.pending)
        ),
        // A failed domain was proven once; it stays on the hourly re-check until it is removed,
        // so restored records bring the Website back without anyone pressing „Prüfen“.
        and(eq(siteDomains.status, 'failed'), notCheckedSince(RECHECK_MS.failed)),
        and(eq(siteDomains.status, 'active'), notCheckedSince(RECHECK_MS.active))
      )
    )
    .limit(SWEEP_BATCH);
  for (const row of due) {
    try {
      await runCheck(row, target);
    } catch (err: unknown) {
      reportBackgroundError(err, { job: 'custom-domain-check', hostname: row.hostname });
    }
  }
  return due.length;
}

const worker = createIntervalWorker({
  name: 'CustomDomainCheck',
  intervalMs: SWEEP_INTERVAL_MS,
  initialDelayMs: 60 * 1000,
  tick: async () => {
    await sweepCustomDomains();
  },
});

export function startCustomDomainCheck(): void {
  if (customDomainTarget()) worker.start();
}
