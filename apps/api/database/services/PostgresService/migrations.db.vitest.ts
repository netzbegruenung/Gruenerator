/**
 * Aufbau von null gegen eine echte, leere PostgreSQL (#2895).
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` — in der CI im Job
 * „Fresh database", lokal gegen einen Wegwerf-Container. Die Datenbank muss
 * leer sein und der Rolle gehören, mit der verbunden wird (die Extensions
 * legt schema.sql selbst an; dafür braucht die Rolle CREATE auf der Datenbank).
 */

import fs from 'fs';

import { COLLAB_SUBTYPE_VALUES } from '@gruenerator/contracts';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { runMigrations } from './migrations.js';
import { getMigrationsPath } from './schema.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;

describe.skipIf(!url)('runMigrations auf einer leeren Datenbank', () => {
  const pool = new pg.Pool({ connectionString: url });
  afterAll(() => pool.end());

  const onDisk = fs
    .readdirSync(getMigrationsPath())
    .filter((f) => f.endsWith('.sql'))
    .sort();

  async function applied(): Promise<string[]> {
    const result = await pool.query<{ filename: string }>('SELECT filename FROM schema_migrations');
    return result.rows.map((r) => r.filename).sort();
  }

  it('lädt das Basisschema und wendet jede Migration an', async () => {
    const before = await pool.query(`SELECT to_regclass('public.profiles') AS t`);
    expect(before.rows[0].t, 'Datenbank ist nicht leer').toBeNull();

    expect(await runMigrations(pool)).toBe(true);
    expect(await applied()).toEqual(onDisk);
  }, 120_000);

  it('ist beim zweiten Boot ein No-op', async () => {
    expect(await runMigrations(pool)).toBe(true);
    expect(await applied()).toEqual(onDisk);
  }, 60_000);

  it('lässt jeden Dokument-Subtyp aus den Contracts zu (auch pdf)', async () => {
    for (const subtype of COLLAB_SUBTYPE_VALUES) {
      await pool.query(
        `INSERT INTO collaborative_documents (title, document_subtype) VALUES ($1, $2)`,
        [`subtype ${subtype}`, subtype]
      );
    }
    const stored = await pool.query<{ document_subtype: string }>(
      `SELECT document_subtype FROM collaborative_documents WHERE title LIKE 'subtype %'`
    );
    expect(stored.rows.map((r) => r.document_subtype).sort()).toEqual(
      [...COLLAB_SUBTYPE_VALUES].sort()
    );
  }, 30_000);

  it('die Spalten der Artikel-Dokumente lassen sich wiederholt anlegen', async () => {
    const sql = fs.readFileSync(
      `${getMigrationsPath()}/zz_20270102b_site_post_documents.sql`,
      'utf8'
    );
    await pool.query(sql);
    await pool.query(sql);

    const user = await pool.query<{ id: string }>(
      `INSERT INTO profiles (email) VALUES ('blog@example.org') RETURNING id`
    );
    const site = await pool.query<{ id: string }>(
      `INSERT INTO user_sites (user_id, subdomain, site_title) VALUES ($1, 'blogdocs', 'B') RETURNING id`,
      [user.rows[0]!.id]
    );
    const newDocument = async () =>
      (
        await pool.query<{ id: string }>(
          `INSERT INTO collaborative_documents (title) VALUES ('Artikel') RETURNING id`
        )
      ).rows[0]!.id;
    const insert = (slug: string, documentId: string | null) =>
      pool.query(`INSERT INTO site_posts (site_id, slug, document_id) VALUES ($1, $2, $3)`, [
        site.rows[0]!.id,
        slug,
        documentId,
      ]);

    // Eine Zeile ohne Dokument aus der Zeit davor verschwindet, danach ist keine mehr möglich.
    await pool.query('ALTER TABLE site_posts ALTER COLUMN document_id DROP NOT NULL');
    await insert('alt', null);
    await pool.query(sql);
    expect((await pool.query(`SELECT 1 FROM site_posts WHERE slug = 'alt'`)).rows).toHaveLength(0);
    await expect(insert('', null)).rejects.toMatchObject({ code: '23502' });

    // Ohne Adresse dürfen beliebig viele Entwürfe nebeneinander liegen.
    const document = await newDocument();
    await insert('', await newDocument());
    await insert('', await newDocument());
    await insert('radweg', document);
    await expect(insert('radweg', await newDocument())).rejects.toMatchObject({ code: '23505' });
    await expect(insert('', document)).rejects.toMatchObject({ code: '23505' });

    await pool.query('DELETE FROM collaborative_documents WHERE id = $1', [document]);
    const left = await pool.query(`SELECT id FROM site_posts WHERE slug = 'radweg'`);
    expect(left.rows).toHaveLength(0);
  }, 30_000);
});
