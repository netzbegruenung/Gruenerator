/** Own domains against the real schema: uniqueness, states, what is served, what gets a certificate. */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import { type DomainDnsResult } from './customDomainDns.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  get pool() {
    return pool;
  },
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
};

const dnsAnswer = vi.hoisted(() => ({
  next: { ok: false, problem: 'txt_missing' } as DomainDnsResult,
}));

vi.mock('../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../../config/env.js', () => ({
  env: {
    SITES_HOST: 'grsites.de',
    SITES_CUSTOM_DOMAIN_TARGET: 'domains.grsites.de',
    PRIMARY_DOMAIN: 'gruenerator.eu',
  },
}));
vi.mock('./customDomainDns.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkDomainDns: vi.fn(async () => dnsAnswer.next),
}));

const domains = await import('./customDomains.js');
const hosts = await import('./customDomainHosts.js');

const owner = randomUUID();
let n = 0;

async function mkSite(opts: { published?: boolean; trashed?: boolean } = {}) {
  const id = randomUUID();
  const handle = `d-${randomUUID().slice(0, 8)}-${n++}`;
  const published = opts.published ?? true;
  await pool.query(
    `INSERT INTO user_sites (id, user_id, subdomain, site_title, is_published, published_snapshot, deleted_at)
     VALUES ($1, $2, $3, 'T', $4, $5, $6)`,
    [id, owner, handle, published, published ? {} : null, opts.trashed ? new Date() : null]
  );
  return { id, handle };
}

const pass = (aliasActive = true): DomainDnsResult => ({ ok: true, aliasActive });

describe.skipIf(!url)('own domains (DB)', () => {
  const dbName = `site_domains_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [owner]);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  beforeEach(() => {
    dnsAnswer.next = { ok: false, problem: 'txt_missing' };
  });

  it('connects a domain as pending with its TXT record, then activates it', async () => {
    const site = await mkSite();
    const set = await domains.setSiteDomain(site.id, 'https://WWW.Anna-Eins.de/');
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.response.target).toBe('domains.grsites.de');
    expect(set.response.domain).toMatchObject({
      hostname: 'www.anna-eins.de',
      alias_hostname: 'anna-eins.de',
      status: 'pending',
      problem: 'txt_missing',
      verify_record_name: '_grsites.www.anna-eins.de',
    });
    expect(set.response.domain?.verify_record_value).toMatch(/^grsites-verify=[A-Za-z0-9_-]{22}$/);
    expect(hosts.lookupCustomHost('www.anna-eins.de')).toBeNull();
    expect(await domains.listCertifiedHosts()).not.toContain('www.anna-eins.de');

    dnsAnswer.next = pass();
    const checked = await domains.checkSiteDomain(site.id);
    expect(checked).toMatchObject({
      domain: { status: 'active', problem: null, alias_active: true },
    });
    expect(hosts.lookupCustomHost('www.anna-eins.de')).toEqual({
      hostname: 'www.anna-eins.de',
      handle: site.handle,
    });
    expect(hosts.lookupCustomHost('anna-eins.de')?.hostname).toBe('www.anna-eins.de');
    // grsites.de/<handle> waits for the host timer to fetch the certificate.
    expect(hosts.customHostnameForHandle(site.handle)).toBeNull();
    const rows = (await pool.query(hosts.ACTIVE_CUSTOM_HOSTS_SQL)).rows;
    hosts.setCustomHosts(rows, new Date(Date.now() + hosts.REDIRECT_GRACE_MS + 1000));
    expect(hosts.customHostnameForHandle(site.handle)).toBe('www.anna-eins.de');
    await hosts.refreshCustomHosts();
    const certified = await domains.listCertifiedHosts();
    expect(certified).toContain('www.anna-eins.de');
    expect(certified).toContain('anna-eins.de');
  });

  it('re-entering the same name keeps the token; another name starts over', async () => {
    const site = await mkSite();
    const first = await domains.setSiteDomain(site.id, 'www.anna-zwei.de');
    const again = await domains.setSiteDomain(site.id, 'WWW.anna-zwei.de');
    if (!first.ok || !again.ok) throw new Error('set failed');
    expect(again.response.domain?.verify_record_value).toBe(
      first.response.domain?.verify_record_value
    );
    const other = await domains.setSiteDomain(site.id, 'anna-zwei.at');
    if (!other.ok) throw new Error('set failed');
    expect(other.response.domain?.hostname).toBe('anna-zwei.at');
    expect(other.response.domain?.verify_record_value).not.toBe(
      first.response.domain?.verify_record_value
    );
  });

  it('an active name, or its other www spelling, belongs to one site only', async () => {
    const a = await mkSite();
    const b = await mkSite();
    dnsAnswer.next = pass();
    expect((await domains.setSiteDomain(a.id, 'www.anna-drei.de')).ok).toBe(true);
    expect((await domains.getSiteDomain(a.id)).domain?.status).toBe('active');
    expect(await domains.setSiteDomain(b.id, 'www.anna-drei.de')).toEqual({
      ok: false,
      reason: 'taken',
    });
    expect(await domains.setSiteDomain(b.id, 'anna-drei.de')).toEqual({
      ok: false,
      reason: 'taken',
    });
  });

  it('an unproven claim never locks the name; the DNS proof decides', async () => {
    const squatter = await mkSite();
    const owner2 = await mkSite();
    expect((await domains.setSiteDomain(squatter.id, 'www.anna-elf.de')).ok).toBe(true);
    const claimed = await domains.setSiteDomain(owner2.id, 'anna-elf.de');
    expect(claimed.ok).toBe(true);
    dnsAnswer.next = pass();
    expect(await domains.checkSiteDomain(owner2.id)).toMatchObject({
      domain: { status: 'active', problem: null },
    });
    // The other claim proves too (say, the owner moved it): it stays pending, `in_use`.
    expect(await domains.checkSiteDomain(squatter.id)).toMatchObject({
      domain: { status: 'pending', problem: 'in_use' },
    });
    expect(hosts.lookupCustomHost('anna-elf.de')?.handle).toBe(owner2.handle);
  });

  it('rejects invalid and own names', async () => {
    const site = await mkSite();
    expect(await domains.setSiteDomain(site.id, 'nicht eine domain')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await domains.setSiteDomain(site.id, 'anna.grsites.de')).toEqual({
      ok: false,
      reason: 'own',
    });
  });

  it('a trashed or unpublished site is neither served nor certified', async () => {
    dnsAnswer.next = pass(false);
    const trashed = await mkSite();
    await domains.setSiteDomain(trashed.id, 'www.anna-vier.de');
    const draft = await mkSite({ published: false });
    await domains.setSiteDomain(draft.id, 'www.anna-fuenf.de');
    await pool.query('UPDATE user_sites SET deleted_at = now() WHERE id = $1', [trashed.id]);
    await hosts.refreshCustomHosts();
    expect(hosts.lookupCustomHost('www.anna-vier.de')).toBeNull();
    expect(hosts.lookupCustomHost('www.anna-fuenf.de')).toBeNull();
    const certified = await domains.listCertifiedHosts();
    expect(certified).not.toContain('www.anna-vier.de');
    expect(certified).not.toContain('www.anna-fuenf.de');
  });

  it('records gone: an active domain fails and stops being served', async () => {
    dnsAnswer.next = pass(false);
    const site = await mkSite();
    await domains.setSiteDomain(site.id, 'www.anna-sechs.de');
    expect(hosts.lookupCustomHost('www.anna-sechs.de')).not.toBeNull();
    expect(hosts.lookupCustomHost('anna-sechs.de')).toBeNull();
    expect(await domains.listCertifiedHosts()).not.toContain('anna-sechs.de');
    dnsAnswer.next = { ok: false, problem: 'not_pointing' };
    expect(await domains.checkSiteDomain(site.id)).toMatchObject({ domain: { status: 'failed' } });
    expect(hosts.lookupCustomHost('www.anna-sechs.de')).toBeNull();
    expect(await domains.listCertifiedHosts()).not.toContain('www.anna-sechs.de');
  });

  it('the sweep re-checks due domains only', async () => {
    const site = await mkSite();
    await domains.setSiteDomain(site.id, 'www.anna-sieben.de');
    dnsAnswer.next = pass();
    const now = new Date();
    expect(await domains.sweepCustomDomains(now)).toBe(0);
    const later = new Date(now.getTime() + 6 * 60 * 1000);
    expect(await domains.sweepCustomDomains(later)).toBeGreaterThanOrEqual(1);
    expect((await domains.getSiteDomain(site.id)).domain?.status).toBe('active');
  });

  it('a failed domain stays on the re-check, however old it is', async () => {
    dnsAnswer.next = pass();
    const site = await mkSite();
    await domains.setSiteDomain(site.id, 'www.anna-zwoelf.de');
    dnsAnswer.next = { ok: false, problem: 'txt_missing' };
    await domains.checkSiteDomain(site.id);
    await pool.query(
      `UPDATE site_domains SET created_at = now() - interval '30 days',
         last_checked_at = now() - interval '2 hours' WHERE site_id = $1`,
      [site.id]
    );
    dnsAnswer.next = pass();
    expect(await domains.sweepCustomDomains()).toBeGreaterThanOrEqual(1);
    expect((await domains.getSiteDomain(site.id)).domain?.status).toBe('active');
  });

  it('remove disconnects; deleting the site removes its row', async () => {
    const site = await mkSite();
    await domains.setSiteDomain(site.id, 'www.anna-acht.de');
    expect(await domains.removeSiteDomain(site.id)).toBe(true);
    expect(await domains.removeSiteDomain(site.id)).toBe(false);
    expect((await domains.getSiteDomain(site.id)).domain).toBeNull();

    const gone = await mkSite();
    await domains.setSiteDomain(gone.id, 'www.anna-neun.de');
    await pool.query('DELETE FROM user_sites WHERE id = $1', [gone.id]);
    expect((await domains.getSiteDomain(gone.id)).domain).toBeNull();
  });
});
