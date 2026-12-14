/**
 * The Mediathek's design filters against a real PostgreSQL: the page query is
 * assembled from clauses (`FILTER_WHERE`, search, format), which neither
 * TypeScript nor the mocked unit test checks.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { listMediathek } = await import('./mediathekQueries.js');
const { CANVAS_SUBTYPE } = await import('../../services/canvas/canvasRepository.js');

const owner = randomUUID();

async function newCanvas(title: string, format: string, trashed = false): Promise<string> {
  const rows = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, is_public, is_deleted, deleted_at)
     VALUES ($1, $2, $2, $3, false, $4, CASE WHEN $4 THEN NOW() END) RETURNING id`,
    [title, owner, CANVAS_SUBTYPE, trashed]
  );
  const id = rows.rows[0]!.id;
  await pool.query(
    `INSERT INTO canvas_documents (document_id, template_type, format, page_count)
     VALUES ($1, 'freeform', $2, 3)`,
    [id, format]
  );
  return id;
}

async function newOffice(title: string, subtype: string, trashed = false): Promise<string> {
  const rows = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, is_public, is_deleted, deleted_at)
     VALUES ($1, $2, $2, $3, false, $4, CASE WHEN $4 THEN NOW() END) RETURNING id`,
    [title, owner, subtype, trashed]
  );
  return rows.rows[0]!.id;
}

describe.skipIf(!url)('listMediathek gegen Postgres', () => {
  const dbName = `mediathek_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  let story: string;
  let header: string;
  let doc: string;
  let sheet: string;

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [owner, 'Ada']);
    story = await newCanvas('Infostand', 'story-portrait');
    header = await newCanvas('Rundbrief', 'newsletter-header');
    await newCanvas('Weg damit', 'story-portrait', true);
    doc = await newOffice('Antrag Radweg', 'docs');
    sheet = await newOffice('Haushalt', 'sheets');
    await newOffice('Alter Antrag', 'docs', true);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('lists every design with its format and page count, without the trashed one', async () => {
    const res = await listMediathek(owner, { typ: 'design' });
    expect(res.total).toBe(2);
    expect(res.items.map((item) => item.id).sort()).toEqual([story, header].sort());
    expect(res.items.find((item) => item.id === header)).toMatchObject({
      kind: 'canvas',
      format: 'newsletter-header',
      pageCount: 3,
    });
  });

  it('narrows to one format, together with a search', async () => {
    expect(
      (await listMediathek(owner, { format: 'story-portrait' })).items.map((i) => i.id)
    ).toEqual([story]);
    expect((await listMediathek(owner, { format: 'story-portrait', search: 'Rund' })).total).toBe(
      0
    );
    expect((await listMediathek(owner, { typ: 'design', search: 'rund' })).total).toBe(1);
  });

  it('leaves documents out unless the client asks for them', async () => {
    const res = await listMediathek(owner, {});
    expect(res.items.some((item) => item.kind === 'office')).toBe(false);
  });

  it('lists documents and sheets with office=1, filtered and searched, without the trashed one', async () => {
    const all = await listMediathek(owner, { office: '1' });
    expect(all.total).toBe(4);
    expect(all.items.find((item) => item.id === doc)).toMatchObject({
      kind: 'office',
      title: 'Antrag Radweg',
      document_subtype: 'docs',
      access_type: 'owner',
    });
    expect(
      (await listMediathek(owner, { office: '1', typ: 'doc' })).items.map((i) => i.id)
    ).toEqual([doc]);
    expect(
      (await listMediathek(owner, { office: '1', typ: 'sheet' })).items.map((i) => i.id)
    ).toEqual([sheet]);
    expect((await listMediathek(owner, { office: '1', search: 'radweg' })).total).toBe(1);
  });
});
