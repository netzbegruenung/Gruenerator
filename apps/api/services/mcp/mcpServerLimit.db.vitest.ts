/**
 * The cap on own MCP servers against a real database: requests at the same moment
 * must not get past it together.
 */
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
vi.mock('./mcpServerPolicy.js', () => ({ MAX_MCP_SERVERS: 2 }));

const { McpServerLimitError, McpServerRegistry } = await import('./McpServerRegistry.js');

describe.skipIf(!url)('McpServerRegistry.create with a cap (DB)', () => {
  const dbName = `mcp_limit_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const add = (person: string, name: string) =>
    McpServerRegistry.create(person, {
      name,
      url: `https://${name}.example.org`,
      authType: 'none',
    });

  async function newPerson() {
    const id = randomUUID();
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [id]);
    return id;
  }

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  it('lets only as many through as fit, also at the same moment', async () => {
    const person = await newPerson();
    const results = await Promise.allSettled(['a', 'b', 'c', 'd', 'e'].map((n) => add(person, n)));

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    for (const r of results) {
      if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(McpServerLimitError);
    }
  });

  it('counts per account and leaves known connectors out', async () => {
    const [one, other] = [await newPerson(), await newPerson()];
    await add(one, 'a');
    await add(one, 'b');
    await pool.query(
      `INSERT INTO mcp_servers (user_id, name, url, auth_type, registry_key)
       VALUES ($1, 'Bahn', 'https://bahn.example.org', 'none', 'bahn')`,
      [other]
    );

    await expect(add(one, 'c')).rejects.toBeInstanceOf(McpServerLimitError);
    await add(other, 'a');
    await expect(add(other, 'b')).resolves.toMatchObject({ name: 'b' });
  });
});
