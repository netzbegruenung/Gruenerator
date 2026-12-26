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

// Roles and the entitlement have their own tests; here the ids they allow go through the real SQL.
const sites = vi.hoisted(() => ({ list: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock('../../services/sites/siteService.js', () => ({
  listSitesFor: sites.list,
  publicSiteOrigin: () => null,
}));
vi.mock('../../services/user/sitesEntitlement.js', () => ({
  isUserSitesEntitled: async () => true,
}));

const { listMediathek } = await import('./mediathekQueries.js');
const { fetchCanvases } = await import('./contentQueries.js');
const { listOffice } = await import('./officeQueries.js');
const { loadRecentWork } = await import('../../services/friends/assistenz/inputs.js');
const { loadSuggestionSources } = await import('../../services/startSuggestions/sources.js');
const { searchOfficeContent } = await import('../docs/docsSearch.js');
const { CANVAS_SUBTYPE } = await import('../../services/canvas/canvasRepository.js');

const owner = randomUUID();

async function newCanvas(
  title: string,
  format: string,
  trashed = false,
  createdBy: string = owner
): Promise<string> {
  const rows = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, is_public, is_deleted, deleted_at)
     VALUES ($1, $2, $2, $3, false, $4, CASE WHEN $4 THEN NOW() END) RETURNING id`,
    [title, createdBy, CANVAS_SUBTYPE, trashed]
  );
  const id = rows.rows[0]!.id;
  await pool.query(
    `INSERT INTO canvas_documents (document_id, template_type, format, page_count)
     VALUES ($1, 'freeform', $2, 3)`,
    [id, format]
  );
  return id;
}

/** What `fromCanvas` leaves behind: a frozen copy, and a Vorlage pointing at it. */
async function saveAsVorlage(
  canvasId: string,
  title: string,
  format: string,
  createdBy: string
): Promise<string> {
  const snapshot = await newCanvas(`${title} (Vorlage)`, format, false, createdBy);
  await pool.query(
    `INSERT INTO user_templates (user_id, type, title, template_type, content_data, metadata)
     VALUES ($1, 'template', $2, 'gruenerator', $3, $4)`,
    [
      createdBy,
      title,
      JSON.stringify({ canvasId: snapshot, canvasType: 'freeform', format }),
      JSON.stringify({ source_canvas_id: canvasId }),
    ]
  );
  return snapshot;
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

  it('lists, counts and searches the sites it is given, without a trashed one', async () => {
    const newSite = async (subdomain: string, title: string, trashed: boolean) => {
      const rows = await pool.query<{ id: string }>(
        `INSERT INTO user_sites (user_id, subdomain, site_title, deleted_at)
         VALUES ($1, $2, $3, CASE WHEN $4 THEN NOW() END) RETURNING id::text AS id`,
        [owner, subdomain, title, trashed]
      );
      return rows.rows[0]!.id;
    };
    const live = await newSite('anna-wien', 'Kandidatur', false);
    const trashed = await newSite('anna-alt', 'Kandidatur alt', true);
    sites.list.mockResolvedValue([{ id: live }, { id: trashed }]);
    const ids = async (query: Parameters<typeof listMediathek>[1]) =>
      (await listMediathek(owner, { ...query, sites: '1' })).items.map((item) => item.id);

    expect(await ids({ typ: 'site' })).toEqual([live]);
    expect(await ids({ typ: 'site', search: 'kandidatur' })).toEqual([live]);
    expect(await ids({ search: 'anna-wien' })).toEqual([live]);
    expect((await listMediathek(owner, { office: '1', sites: '1' })).total).toBe(5);
    expect((await listMediathek(owner, { office: '1' })).total).toBe(4);
    await pool.query('DELETE FROM user_sites WHERE user_id = $1', [owner]);
  });

  describe('with designs saved as a Vorlage', () => {
    const author = randomUUID();
    const reader = randomUUID();
    let sharepic: string;
    let deck: string;

    beforeAll(async () => {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2), ($3, $4)', [
        author,
        'Grace',
        reader,
        'Joan',
      ]);
      sharepic = await newCanvas('Danke', 'post-portrait', false, author);
      deck = await newCanvas('Vortrag', 'slide-16-9', false, author);
      const snapshots = [
        await saveAsVorlage(sharepic, 'Danke', 'post-portrait', author),
        await saveAsVorlage(deck, 'Vortrag', 'slide-16-9', author),
      ];
      await pool.query(
        `UPDATE collaborative_documents SET permissions = $2::jsonb WHERE id = ANY($1::uuid[])`,
        [[deck, ...snapshots], JSON.stringify({ [reader]: { level: 'viewer' } })]
      );
    });

    it('lists the originals, not the frozen snapshots', async () => {
      for (const query of [{}, { office: '1' }, { typ: 'design' }] as const) {
        const res = await listMediathek(author, query);
        expect(res.items.map((item) => item.id).sort()).toEqual([sharepic, deck].sort());
        expect(res).toMatchObject({ total: 2, hasMore: false });
      }
      expect(await listMediathek(author, { limit: '1', offset: '1' })).toMatchObject({
        total: 2,
        hasMore: false,
      });
      expect((await listMediathek(author, { search: 'Vorlage' })).total).toBe(0);
    });

    it('hides a shared deck snapshot from the person it is shared with', async () => {
      const res = await listMediathek(reader, { office: '1' });
      expect(res.items.map((item) => item.id)).toEqual([deck]);
      expect(res.total).toBe(1);
    });

    it('keeps the snapshots out of the content feed and the office library too', async () => {
      expect((await fetchCanvases(author, 10, null)).map((item) => item.id).sort()).toEqual(
        [sharepic, deck].sort()
      );
      for (const user of [author, reader]) {
        const res = await listOffice(user, { typ: 'pres' });
        expect(res.items.map((item) => item.id)).toEqual([deck]);
        expect(res.total).toBe(1);
      }
    });

    it('finds the original in the chat search, not its snapshot', async () => {
      const hits = await searchOfficeContent(author, 'Danke', { subtypes: [CANVAS_SUBTYPE] });
      expect(hits.map((hit) => hit.id)).toEqual([sharepic]);
    });

    it('names only the originals as recent work', async () => {
      await pool.query(
        'UPDATE profiles SET ai_consent_at = NOW(), memory_enabled = false WHERE id = $1',
        [author]
      );
      const sources = await loadSuggestionSources(author);
      expect(sources?.items.map((item) => item.id).sort()).toEqual([sharepic, deck].sort());
      expect((await loadRecentWork(author)).map((item) => item.title).sort()).toEqual([
        'Danke',
        'Vortrag',
      ]);
    });
  });
});
