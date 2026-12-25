/** Duplicating a site against the real schema: address, title, draft, project and rights. */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
};

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../user/sitesEntitlement.js', () => ({ isUserSitesEntitled: async () => true }));
// No Hocuspocus here: an unopened site has no Yjs state, so the copy reads the row.
vi.mock('./siteDraftDoc.js', () => ({
  readSiteDraft: async () => null,
  siteRoom: (id: string) => `site-${id}`,
}));

const service = await import('./siteService.js');

describe.skipIf(!url)('site duplicate (DB)', () => {
  const dbName = `site_dup_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const person = randomUUID();
  const other = randomUUID();
  const handle = () => `d-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P'), ($2, 'O')", [
      person,
      other,
    ]);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  async function source() {
    const created = await service.createSiteFor(person, {
      subdomain: handle(),
      site_title: 'Anna Beispiel',
      tagline: 'Für den Rat',
    });
    if (!created.ok) throw new Error(created.message);
    return created.site;
  }

  it('copies the draft as a new, unpublished site under <address>-kopie', async () => {
    const original = await source();
    const copied = await service.duplicateSiteFor(person, original.id);
    expect(copied.ok).toBe(true);
    if (!copied.ok) return;
    expect(copied.site.id).not.toBe(original.id);
    expect(copied.site.subdomain).toBe(`${original.subdomain}-kopie`);
    expect(copied.site.site_title).toBe('Anna Beispiel (Kopie)');
    expect(copied.site.tagline).toBe('Für den Rat');
    expect(copied.site.is_published).toBe(false);
    expect(copied.site.sections?.pages?.length).toBeGreaterThan(0);
  });

  it('takes the next free address for a second copy', async () => {
    const original = await source();
    const first = await service.duplicateSiteFor(person, original.id);
    const second = await service.duplicateSiteFor(person, original.id);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.site.subdomain).toBe(`${original.subdomain}-kopie-2`);
  });

  it('is for admins of the original only', async () => {
    const original = await source();
    await pool.query(
      "INSERT INTO site_members (site_id, user_id, role, added_by) VALUES ($1, $2, 'editor', $3)",
      [original.id, other, person]
    );
    expect(await service.duplicateSiteFor(other, original.id)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect(await service.duplicateSiteFor(other, randomUUID())).toMatchObject({
      ok: false,
      code: 'not_found',
    });
  });
});
