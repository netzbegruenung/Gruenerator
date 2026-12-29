/**
 * Creating a link page or business card for chat and MCP against the real schema: only the
 * person's own details, nothing invented, nothing created when something does not fit.
 */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const mocks = vi.hoisted(() => ({ entitled: vi.fn(async () => true), pickImage: vi.fn() }));

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (sql: string, params: unknown[]) => (await pool.query(sql, params)).rows,
  }),
}));
vi.mock('../user/sitesEntitlement.js', () => ({ isUserSitesEntitled: mocks.entitled }));
// A stock photo would be an invented portrait; nothing here may look for one.
vi.mock('./generation/runSiteGeneration.js', () => ({ pickImage: mocks.pickImage }));

const { createFormatSite } = await import('./createFormatSite.js');
const { createSiteFor } = await import('./siteService.js');
const { SITES_PER_ACCOUNT_MAX } = await import('@gruenerator/contracts');

type Input = Parameters<typeof createFormatSite>[1];
type Over = Partial<Omit<Input, 'page'>> & { page?: Partial<Input['page']> };

describe.skipIf(!url)('createFormatSite (DB)', () => {
  const dbName = `format_create_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const handle = () => `f-${randomUUID().slice(0, 8)}`;

  async function newPerson() {
    const id = randomUUID();
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [id]);
    return id;
  }
  const linkPage = ({ page, ...over }: Over = {}): Input => ({
    subdomain: handle(),
    groupId: null,
    format: { kind: 'links', design: 'klar' },
    ...over,
    page: { name: 'Anna Beispiel', ...page },
  });
  const countSites = async (person: string) =>
    (await pool.query('SELECT 1 FROM user_sites WHERE user_id = $1', [person])).rowCount;
  /** A published website of the person with one published article. */
  async function blogSite(person: string) {
    const made = await createSiteFor(person, { subdomain: handle(), site_title: 'Blog' });
    if (!made.ok) throw new Error(made.message);
    await pool.query(
      `WITH d AS (INSERT INTO collaborative_documents (title) VALUES ('A') RETURNING id)
       INSERT INTO site_posts (site_id, slug, status, published_at, document_id)
       SELECT $1, 'a', 'published', now(), d.id FROM d`,
      [made.site.id]
    );
    await pool.query('UPDATE user_sites SET is_published = true WHERE id = $1', [made.site.id]);
    return made.site;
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

  it('creates a private link page with the links and themes in their order', async () => {
    const person = await newPerson();
    const links = ['Spenden', 'Mitmachen', 'Termine'].map((title) => ({
      title,
      link: `https://a.de/${title}`,
    }));
    const themes = [
      { title: 'Klima', text: 'Radwege' },
      { title: 'Wohnen', text: 'Bezahlbar' },
    ];

    const made = await createFormatSite(person, linkPage({ page: { links, themes } }));

    if (!made.ok) throw new Error(JSON.stringify(made));
    expect(made.site.is_published).toBe(false);
    expect(made.site.theme).toBe('hell');
    expect(made.site.sections?.format).toEqual({ kind: 'links', design: 'klar' });
    const blocks = made.site.sections!.pages![0]!.blocks as any[];
    expect(blocks.map((block) => block.type)).toEqual(['hero', 'actions', 'themes']);
    expect(blocks[1].items.map((item: any) => item.text)).toEqual(links.map((l) => l.title));
    expect(blocks[2].items.map((item: any) => item.title)).toEqual(['Klima', 'Wohnen']);
    // Nothing the person did not say.
    expect(made.site.contact_phone).toBeFalsy();
    expect(made.site.contact_email).toBeFalsy();
    expect(made.site.profile_image).toBeFalsy();
    expect(mocks.pickImage).not.toHaveBeenCalled();
  });

  it('takes the colour and details given for a card', async () => {
    const made = await createFormatSite(
      await newPerson(),
      linkPage({
        format: { kind: 'card', design: 'karte', intro: 'Hallo', address: 'Markt 1' },
        page: {
          phone: '+49 30 1',
          email: 'a@b.de',
          tagline: 'Stadträtin',
          socialLinks: { instagram: 'https://instagram.com/a' },
          variant: 'dunkel',
        },
      })
    );

    if (!made.ok) throw new Error(JSON.stringify(made));
    expect(made.site).toMatchObject({
      theme: 'dunkel',
      tagline: 'Stadträtin',
      contact_phone: '+49 30 1',
      contact_email: 'a@b.de',
      social_links: { instagram: 'https://instagram.com/a' },
      sections: { format: { kind: 'card', design: 'karte', intro: 'Hallo', address: 'Markt 1' } },
    });
  });

  it('shows the articles of the one website that has any, of none when two do', async () => {
    const person = await newPerson();
    const source = await blogSite(person);

    const one = await createFormatSite(person, linkPage());
    expect(one.ok && one.site.sections?.format).toMatchObject({ postsFrom: source.id });
    expect(one.ok && one.source?.id).toBe(source.id);

    await blogSite(person);
    const two = await createFormatSite(person, linkPage());
    expect(two.ok && two.site.sections?.format).not.toHaveProperty('postsFrom');
    expect(two.ok && two.sources).toHaveLength(2);

    const named = await createFormatSite(
      person,
      linkPage({ format: { kind: 'links', design: 'klar', postsFrom: source.subdomain } })
    );
    expect(named.ok && named.site.sections?.format).toMatchObject({ postsFrom: source.id });

    const off = await createFormatSite(
      person,
      linkPage({ format: { kind: 'links', design: 'klar', live: false } })
    );
    expect(off.ok && off.site.sections?.format).toEqual({
      kind: 'links',
      design: 'klar',
      live: false,
    });
  });

  it('takes no source that is offline, none for Kacheln, and a project page only its own', async () => {
    const person = await newPerson();
    const source = await blogSite(person);

    const tiles = await createFormatSite(
      person,
      linkPage({ format: { kind: 'links', design: 'kacheln' } })
    );
    expect(tiles.ok && tiles.source).toBeNull();

    const group = randomUUID();
    await pool.query("INSERT INTO groups (id, name, created_by) VALUES ($1, 'OV', $2)", [
      group,
      person,
    ]);
    await pool.query(
      "INSERT INTO group_memberships (group_id, user_id, role) VALUES ($1, $2, 'admin')",
      [group, person]
    );
    const shared = await createFormatSite(person, linkPage({ groupId: group }));
    expect(shared).toMatchObject({ ok: true, source: null, sources: [] });

    await pool.query('UPDATE user_sites SET is_published = false WHERE id = $1', [source.id]);
    const offline = await createFormatSite(person, linkPage());
    expect(offline).toMatchObject({ ok: true, source: null, sources: [] });
  });

  it.each<[string, Over, string]>([
    [
      'links on a card',
      {
        format: { kind: 'card', design: 'karte' },
        page: { links: [{ title: 'A', link: 'https://a.de' }] },
      },
      'links',
    ],
    [
      'themes on tiles',
      {
        format: { kind: 'links', design: 'kacheln' },
        page: { themes: [{ title: 'A', text: 'b' }] },
      },
      'themen',
    ],
    [
      'a seventh link',
      {
        page: {
          links: Array.from({ length: 7 }, (_, i) => ({ title: `L${i}`, link: 'https://a.de' })),
        },
      },
      'links',
    ],
    [
      'a javascript link',
      { page: { links: [{ title: 'A', link: 'javascript:alert(1)' }] } },
      'links.0.link',
    ],
    ['an anchor', { page: { links: [{ title: 'A', link: '#kontakt' }] } }, 'links.0.link'],
    ['a photo not in the library', { page: { image: 'mediathek:abc123' } }, 'foto'],
    ['a stock photo', { page: { image: 'stock:Porträt' } }, 'foto'],
    ['a broken email', { page: { email: 'nix' } }, 'email'],
    ['letters as phone', { page: { phone: 'ruf an' } }, 'telefon'],
    [
      'a plain-http profile',
      { page: { socialLinks: { instagram: 'http://a.de' } } },
      'kanaele.instagram',
    ],
    [
      'a design of the other form',
      { format: { kind: 'links', design: 'karte' as never } },
      'design',
    ],
    [
      'an unknown article source',
      { format: { kind: 'links', design: 'klar', postsFrom: 'gibtsnicht' } },
      'artikel_aus',
    ],
  ])('refuses %s and creates nothing', async (_case, over, path) => {
    const person = await newPerson();

    const made = await createFormatSite(person, linkPage(over));

    expect(made).toMatchObject({ ok: false, code: 'invalid' });
    expect(!made.ok && 'issues' in made && made.issues.map((issue) => issue.path)).toContain(path);
    expect(await countSites(person)).toBe(0);
  });

  it('refuses a taken address with the message of site_anlegen', async () => {
    const person = await newPerson();
    const first = linkPage();
    expect((await createFormatSite(person, first)).ok).toBe(true);
    expect(await createFormatSite(person, linkPage({ subdomain: first.subdomain }))).toEqual(
      await createSiteFor(person, { subdomain: first.subdomain, site_title: 'T' })
    );
  });

  it('refuses a full account, a foreign project and an account without Sites', async () => {
    const full = await newPerson();
    for (let i = 0; i < SITES_PER_ACCOUNT_MAX; i++) {
      await createSiteFor(full, { subdomain: handle(), site_title: 'T' });
    }
    expect(await createFormatSite(full, linkPage())).toMatchObject({ code: 'limit' });

    const person = await newPerson();
    const groupId = randomUUID();
    await pool.query(`INSERT INTO groups (id, name, created_by) VALUES ($1, 'G', $2)`, [
      groupId,
      person,
    ]);
    expect(await createFormatSite(person, linkPage({ groupId }))).toMatchObject({
      code: 'forbidden',
    });

    mocks.entitled.mockResolvedValueOnce(false);
    expect(await createFormatSite(person, linkPage())).toMatchObject({ code: 'not_entitled' });
    expect(await countSites(person)).toBe(0);
  });
});
