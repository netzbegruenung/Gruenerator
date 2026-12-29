/**
 * The articles of a link page against a real PostgreSQL: whose are shown, when the page falls
 * back to its fixed links, and who may name another site as the source. Creates its own database.
 */
import { randomUUID } from 'node:crypto';

import {
  articleDocSchema,
  publishedSiteSnapshotSchema,
  siteDraftFromSite,
  type SiteFormat,
} from '@gruenerator/contracts';
import {
  blockNoteToHtml,
  docSignals,
  docTextHash,
  PostgresPersistence,
} from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME } from '@gruenerator/shared/yjs';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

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
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
  async transaction<T>(callback: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

vi.mock('../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
// Publishing reads the article's document from the collab service, which is not running here.
vi.mock('../docs/docContentService.js', () => ({
  readLiveDocument: async (documentId: string) => {
    const persistence = new PostgresPersistence(
      async (sql, params) => (await pool.query<Record<string, unknown>>(sql, params)).rows
    );
    const doc = new Y.Doc();
    const stored = await persistence.loadDocument(documentId);
    if (stored) Y.applyUpdate(doc, stored);
    const html = blockNoteToHtml(doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME));
    const signals = docSignals(doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME));
    return { html, hash: docTextHash(html), signals };
  },
}));
vi.mock('../user/sitesEntitlement.js', () => ({ isUserSitesEntitled: async () => true }));

const { loadFormatArticles } = await import('./formatArticles.js');
const service = await import('./siteService.js');
const posts = await import('./blog/postService.js');
const { setCustomHosts } = await import('./customDomainHosts.js');

const ORIGIN = 'https://grsites.de';
const NOT_ALLOWED = {
  path: 'sections.format.postsFrom',
  message:
    'Du kannst die Artikel dieser Website nicht verwenden. Wähle unter „Artikel aus“ eine andere.',
};
const LEGAL = {
  name: 'Anna Beispiel',
  street: 'Musterstraße 1',
  postal_code: '10115',
  city: 'Berlin',
  email: 'anna@example.org',
  phone: '+49 30 123456',
};

const links = (patch: Partial<Extract<SiteFormat, { kind: 'links' }>> = {}): SiteFormat => ({
  kind: 'links',
  design: 'klar',
  ...patch,
});

const body = articleDocSchema.parse({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ein Absatz.' }] }],
});

const snapshot = publishedSiteSnapshotSchema.parse({
  version: 3,
  locale: 'de-DE',
  site_title: 'Quelle',
  tagline: '',
  profile_image: '',
  contact_email: '',
  contact_phone: '',
  social_links: {},
  sections: {
    pages: [{ id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] }],
  },
  legal: LEGAL,
});

describe.skipIf(!url)('Artikel einer Linkseite (DB)', () => {
  const dbName = `format_articles_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const person = randomUUID();
  const stranger = randomUUID();

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [person, stranger]) {
      await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [id]);
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  async function createSite(owner = person) {
    const created = await service.createSiteFor(owner, {
      subdomain: `a-${randomUUID().slice(0, 8)}`,
      site_title: 'T',
      legal: LEGAL,
    });
    if (!created.ok) throw new Error(created.message);
    return created.site;
  }

  async function publishSite(siteId: string) {
    await pool.query(
      `UPDATE user_sites SET is_published = true, published_snapshot = $2 WHERE id = $1`,
      [siteId, JSON.stringify(snapshot)]
    );
  }

  async function publishArticle(siteId: string, title: string) {
    const draft = await posts.createSitePost(person, siteId, { title, body });
    if (!draft.ok) throw new Error(draft.reason);
    const live = await posts.publishSitePost(person, siteId, draft.value.id, {
      action: 'publish',
      rev: draft.value.rev,
    });
    if (!live.ok) throw new Error(live.reason);
  }

  const load = (handle: string, format: SiteFormat | undefined, atRoot = false) =>
    loadFormatArticles({ handle, atRoot, origin: ORIGIN }, format);

  it('takes the three newest articles of the site itself, with relative links', async () => {
    const site = await createSite();
    for (const title of ['Eins', 'Zwei', 'Drei', 'Vier']) await publishArticle(site.id, title);
    const found = await load(site.subdomain, links());
    expect(found?.posts.map((p) => p.slug)).toEqual(['vier', 'drei', 'zwei']);
    expect(found?.indexHref).toBe(`/${site.subdomain}/blog`);
    expect(found?.postHref('vier')).toBe(`/${site.subdomain}/blog/vier`);
    const atRoot = await load(site.subdomain, links({ live: true }), true);
    expect(atRoot?.indexHref).toBe('/blog');
  });

  it('shows fixed links without live, on Kacheln, on a card, on a website, without articles', async () => {
    const site = await createSite();
    expect(await load(site.subdomain, links())).toBeNull();
    await publishArticle(site.id, 'Eins');
    expect(await load(site.subdomain, links({ live: false }))).toBeNull();
    expect(await load(site.subdomain, links({ design: 'kacheln' }))).toBeNull();
    expect(await load(site.subdomain, { kind: 'card', design: 'karte' })).toBeNull();
    expect(await load(site.subdomain, undefined)).toBeNull();
  });

  it('links to the source on the sites host, or on its own domain', async () => {
    const source = await createSite();
    await publishArticle(source.id, 'Eins');
    await publishSite(source.id);
    const found = await load('linkseite', links({ postsFrom: source.id }));
    expect(found?.indexHref).toBe(`${ORIGIN}/${source.subdomain}/blog`);
    expect(found?.postHref('eins')).toBe(`${ORIGIN}/${source.subdomain}/blog/eins`);

    setCustomHosts([
      {
        hostname: 'www.anna.de',
        alias_active: false,
        verified_at: new Date(0),
        subdomain: source.subdomain,
      },
    ]);
    const own = await load('linkseite', links({ postsFrom: source.id }));
    setCustomHosts([]);
    expect(own?.postHref('eins')).toBe('https://www.anna.de/blog/eins');
  });

  it.each([
    ['offline', 'UPDATE user_sites SET is_published = false WHERE id = $1'],
    ['moderated', "UPDATE user_sites SET moderation = 'removed' WHERE id = $1"],
    ['in the trash', 'UPDATE user_sites SET deleted_at = NOW() WHERE id = $1'],
  ])('falls back to fixed links while the source is %s', async (_state, sql) => {
    const source = await createSite();
    await publishArticle(source.id, 'Eins');
    await publishSite(source.id);
    const format = links({ postsFrom: source.id });
    expect(await load('linkseite', format)).not.toBeNull();
    await pool.query(sql, [source.id]);
    expect(await load('linkseite', format)).toBeNull();
  });

  it('falls back while the project of the source is in the trash', async () => {
    const groupId = randomUUID();
    await pool.query(`INSERT INTO groups (id, name, created_by) VALUES ($1, 'G', $2)`, [
      groupId,
      person,
    ]);
    const source = await createSite();
    await publishArticle(source.id, 'Eins');
    await publishSite(source.id);
    await pool.query('UPDATE user_sites SET group_id = $2 WHERE id = $1', [source.id, groupId]);
    const format = links({ postsFrom: source.id });
    expect(await load('linkseite', format)).not.toBeNull();
    await pool.query('UPDATE groups SET deleted_at = NOW() WHERE id = $1', [groupId]);
    expect(await load('linkseite', format)).toBeNull();
  });

  it('falls back for a source that does not exist', async () => {
    expect(await load('linkseite', links({ postsFrom: randomUUID() }))).toBeNull();
  });

  it('publishes only with the editor role on the source; an unknown id reads the same', async () => {
    const page = await createSite();
    const foreign = await createSite(stranger);
    const check = (postsFrom: string) =>
      service.checkSitePublish(
        page,
        { ...siteDraftFromSite(page), format: links({ postsFrom }) },
        { groupId: null, creatorId: person, userId: person }
      );

    const refused = { ok: false, issues: [NOT_ALLOWED] };
    expect(await check(foreign.id)).toEqual(refused);
    expect(await check(randomUUID())).toEqual(refused);
    await pool.query(
      `INSERT INTO site_members (site_id, user_id, role) VALUES ($1, $2, 'viewer')`,
      [foreign.id, person]
    );
    expect(await check(foreign.id)).toEqual(refused);
    await pool.query(
      `UPDATE site_members SET role = 'editor' WHERE site_id = $1 AND user_id = $2`,
      [foreign.id, person]
    );
    expect(await check(foreign.id)).toMatchObject({ ok: true });
    expect(await check(page.id)).toMatchObject({ ok: true });
  });

  it('publishes while the page shows no articles, whatever source it still names', async () => {
    const page = await createSite();
    const foreign = await createSite(stranger);
    const check = (patch: Parameters<typeof links>[0]) =>
      service.checkSitePublish(
        page,
        { ...siteDraftFromSite(page), format: links({ postsFrom: foreign.id, ...patch }) },
        { groupId: null, creatorId: person, userId: person }
      );
    expect(await check({ live: false })).toMatchObject({ ok: true });
    expect(await check({ design: 'kacheln' })).toMatchObject({ ok: true });
  });
});
