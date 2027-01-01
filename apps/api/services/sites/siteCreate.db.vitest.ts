/** Creating a site and its pre-check against the real schema: address, quota, project rights. */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../user/sitesEntitlement.js', () => ({ isUserSitesEntitled: async () => true }));

const service = await import('./siteService.js');
const { SITES_PER_ACCOUNT_MAX } = await import('@gruenerator/contracts');

describe.skipIf(!url)('site create (DB)', () => {
  const dbName = `site_create_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const person = randomUUID();
  const handle = () => `c-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [person]);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  it('the pre-check refuses what the create refuses: a taken address', async () => {
    const name = handle();
    expect(await service.precheckSiteCreate(person, { subdomain: name })).toBeNull();
    const created = await service.createSiteFor(person, { subdomain: name, site_title: 'T' });
    expect(created.ok).toBe(true);
    expect(await service.precheckSiteCreate(person, { subdomain: name })).toMatchObject({
      code: 'taken',
    });
    expect(await service.createSiteFor(person, { subdomain: name, site_title: 'T' })).toMatchObject(
      {
        ok: false,
        code: 'taken',
      }
    );
  });

  it('a project the person does not administer is forbidden in both', async () => {
    const groupId = randomUUID();
    await pool.query(`INSERT INTO groups (id, name, created_by) VALUES ($1, 'G', $2)`, [
      groupId,
      person,
    ]);
    expect(
      await service.precheckSiteCreate(person, { subdomain: handle(), group_id: groupId })
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await service.createSiteFor(person, {
        subdomain: handle(),
        site_title: 'T',
        group_id: groupId,
      })
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('a full account is refused before and at the create', async () => {
    const full = randomUUID();
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'F')", [full]);
    for (let i = 0; i < SITES_PER_ACCOUNT_MAX; i++) {
      expect((await service.createSiteFor(full, { subdomain: handle(), site_title: 'T' })).ok).toBe(
        true
      );
    }
    expect(await service.precheckSiteCreate(full, { subdomain: handle() })).toMatchObject({
      code: 'limit',
    });
    expect(
      await service.createSiteFor(full, { subdomain: handle(), site_title: 'T' })
    ).toMatchObject({ ok: false, code: 'limit' });
  });

  it('an invalid address is refused without a query', async () => {
    expect(await service.precheckSiteCreate(person, { subdomain: 'A B' })).toMatchObject({
      code: 'invalid_handle',
    });
  });
});
