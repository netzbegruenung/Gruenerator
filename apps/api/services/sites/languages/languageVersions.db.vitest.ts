/**
 * Language versions against a real PostgreSQL: one run at a time, corrections, what goes stale and
 * what visitors get. Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own database.
 */
import { randomUUID } from 'node:crypto';

import { publishedSiteSnapshotSchema } from '@gruenerator/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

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

vi.mock('../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));

const translateGermanXml = vi.hoisted(() =>
  vi.fn<(params: { texts: readonly string[] }) => Promise<string[]>>()
);
vi.mock('../../translation/translate.js', () => ({
  translateGermanXml,
  translationErrorMessage: () => 'Kontingent aufgebraucht',
}));
const writeDraft = vi.hoisted(() => vi.fn<(siteId: string) => Promise<void>>());
vi.mock('./easyLanguage.js', () => ({ writeEasyLanguageDraft: writeDraft }));

const versions = await import('./languageVersions.js');
const { siteTextsHash } = await import('./siteTexts.js');

const owner = randomUUID();
const siteId = randomUUID();
const handle = `lang-${siteId.slice(0, 8)}`;

const snapshot = (tagline: string, further = false) =>
  publishedSiteSnapshotSchema.parse({
    version: 3,
    locale: 'de-DE',
    site_title: 'Anna',
    tagline,
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    sections: {
      pages: [
        { id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] },
        ...(further ? [{ id: 'mehr', slug: 'mehr', title: 'Mehr', blocks: [] }] : []),
      ],
    },
    legal: {
      name: 'Anna',
      street: 'Weg 1',
      postal_code: '10115',
      city: 'Berlin',
      email: 'anna@example.org',
      phone: '+49 30 123456',
    },
  });
const publish = (tagline: string, further = false) =>
  pool.query('UPDATE user_sites SET is_published = true, published_snapshot = $2 WHERE id = $1', [
    siteId,
    JSON.stringify(snapshot(tagline, further)),
  ]);
const settled = async () => {
  await vi.waitFor(async () => {
    const { versions: list } = await versions.listSiteLanguages(siteId);
    expect(list.some((version) => version.status === 'working')).toBe(false);
  });
  return (await versions.listSiteLanguages(siteId)).versions;
};
const translate = async () => {
  expect(await versions.startSiteTranslation(siteId, 'en', owner)).toBe(true);
  return settled();
};
const online = () => versions.publicSiteLanguages(handle, snapshot('x'), 'en');
const texts = (translations: Record<string, { text: string }> | null) =>
  Object.values(translations ?? {}).map((entry) => entry.text);

describe.skipIf(!url)('Sprachfassungen (languageVersions)', () => {
  const dbName = `site_languages_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [owner, 'P']);
    await pool.query(
      `INSERT INTO user_sites (id, user_id, subdomain, site_title, languages_enabled)
       VALUES ($1, $2, $3, 'T', true)`,
      [siteId, owner, handle]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM site_language_versions');
    await publish('Mehr Bäume');
    translateGermanXml
      .mockReset()
      .mockImplementation(async ({ texts: sent }) => sent.map((text) => `EN ${text}`));
    writeDraft.mockReset().mockImplementation(async (id) => {
      await pool.query(
        `UPDATE site_language_versions SET draft_text = 'Entwurf', source_hash = 'alt' WHERE site_id = $1`,
        [id]
      );
    });
  });

  it('puts a translation online at once and translates only what changed later', async () => {
    expect(await translate()).toMatchObject([
      { language: 'en', status: 'ready', online: true, outdated: false },
    ]);
    const before = await online();
    expect(before.languages).toEqual(['en']);
    expect(texts(before.translations)).toEqual(['EN Mehr Bäume']);

    await publish('Weniger Autos');
    expect((await versions.listSiteLanguages(siteId)).versions[0]!.outdated).toBe(true);
    await versions.refreshSiteTranslations(siteId, owner);
    expect((await settled())[0]!.outdated).toBe(false);
    expect(texts((await online()).translations)).toEqual(['EN Weniger Autos']);
    expect(translateGermanXml).toHaveBeenCalledTimes(2);
  });

  it('refuses a second run while one is under way', async () => {
    let release = () => {};
    translateGermanXml.mockImplementation(
      ({ texts: sent }) => new Promise((resolve) => (release = () => resolve([...sent])))
    );
    const starts = await Promise.all([
      versions.startSiteTranslation(siteId, 'en', owner),
      versions.startSiteTranslation(siteId, 'en', owner),
    ]);
    expect(starts.sort()).toEqual([false, true]);
    await vi.waitFor(() => expect(translateGermanXml).toHaveBeenCalled());
    release();
    await settled();
  });

  it('keeps a correction made while a run is under way', async () => {
    await translate();
    const [entry] = (await versions.siteTranslationTexts(siteId, 'en'))!;
    await versions.setSiteTranslationText(siteId, 'en', entry!.key, 'More trees');
    await versions.startSiteTranslation(siteId, 'en', owner);
    await settled();
    expect(texts((await online()).translations)).toEqual(['More trees']);
    expect(await versions.setSiteTranslationText(siteId, 'en', 'fremd', 'x')).toBeNull();
  });

  it('a failed run says why and leaves what is online alone', async () => {
    await translate();
    await publish('Neu');
    translateGermanXml.mockRejectedValue(new Error('456'));
    expect(await translate()).toMatchObject([
      { status: 'failed', error: 'Kontingent aufgebraucht', online: true, outdated: true },
    ]);
  });

  it('takes over a run that died with its process', async () => {
    await pool.query(
      `INSERT INTO site_language_versions (site_id, language, status, started_at)
       VALUES ($1, 'en', 'working', now() - interval '20 minutes')`,
      [siteId]
    );
    expect((await versions.listSiteLanguages(siteId)).versions[0]!.status).toBe('failed');
    expect(await translate()).toMatchObject([{ status: 'ready' }]);
  });

  it('puts Leichte Sprache online only when released, and never rewrites it by itself', async () => {
    await versions.startEasyLanguageDraft(siteId, owner, async () => null);
    expect(await settled()).toMatchObject([{ status: 'ready', online: false, outdated: true }]);
    expect((await online()).languages).toEqual([]);
    expect(await versions.setSiteEasyText(siteId, 'Fertig', true)).toEqual({
      draft: 'Fertig',
      published: 'Fertig',
      check: null,
    });
    expect((await online()).languages).toEqual(['leichte-sprache']);
    await versions.refreshSiteTranslations(siteId, owner);
    expect(writeDraft).toHaveBeenCalledTimes(1);
    await pool.query(`UPDATE site_language_versions SET status = 'working'`);
    expect(await versions.setSiteEasyText(siteId, 'X', false)).toBe('busy');
  });

  it('a new draft neither hides that the page is old nor goes unnoticed', async () => {
    const hashOf = async () => siteTextsHash((await versions.publishedSnapshot(siteId))!);
    writeDraft.mockImplementation(async (id) => {
      await pool.query(
        `UPDATE site_language_versions
         SET draft_text = 'Entwurf ' || $2, source_hash = $2, draft_check = 'unchecked' WHERE site_id = $1`,
        [id, await hashOf()]
      );
    });
    const draft = async () => {
      await versions.startEasyLanguageDraft(siteId, owner, async () => null);
      return (await settled())[0]!;
    };
    expect(await draft()).toMatchObject({ outdated: false, has_draft: true, draft_waiting: false });
    expect((await versions.siteEasyText(siteId))!.check).toBe('unchecked');
    await versions.setSiteEasyText(siteId, 'Alt', true);
    expect((await versions.siteEasyText(siteId))!.check).toBeNull();

    await publish('Neu');
    expect(await draft()).toMatchObject({ online: true, outdated: true, draft_waiting: true });
    await versions.setSiteEasyText(siteId, 'Neu', true);
    expect((await versions.listSiteLanguages(siteId)).versions[0]).toMatchObject({
      outdated: false,
      draft_waiting: false,
    });
  });

  it('a text can be saved again once its run died', async () => {
    await versions.startEasyLanguageDraft(siteId, owner, async () => null);
    await settled();
    await pool.query(
      `UPDATE site_language_versions SET status = 'working', started_at = now() - interval '20 minutes'`
    );
    expect(await versions.setSiteEasyText(siteId, 'X', true)).toMatchObject({ published: 'X' });
  });

  it('switched off is offline and untouched, switched on again is back', async () => {
    await translate();
    await versions.updateSiteLanguages(siteId, { enabled: false, notice: false });
    expect((await online()).languages).toEqual([]);
    expect(await versions.listSiteLanguages(siteId)).toMatchObject({
      enabled: false,
      notice: false,
      versions: [{ online: false }],
    });
    await publish('Neu');
    await versions.refreshSiteTranslations(siteId, owner);
    expect(translateGermanXml).toHaveBeenCalledTimes(1);
    await versions.updateSiteLanguages(siteId, { enabled: true });
    expect(await online()).toMatchObject({ languages: ['en'], notice: false });
    await versions.updateSiteLanguages(siteId, { notice: true });
    expect((await online()).notice).toBe(true);
  });

  it('a link page and a business card have none', () => {
    const website = snapshot('x');
    expect(versions.hasLanguageVersions(website)).toBe(true);
    for (const format of [
      { kind: 'links', design: 'klar' },
      { kind: 'card', design: 'karte' },
    ] as const) {
      const form = { ...website, sections: { ...website.sections, format } };
      expect(versions.hasLanguageVersions(form)).toBe(false);
    }
  });

  it('rests while the Website has further pages', async () => {
    await translate();
    await publish('Mehr Bäume', true);
    expect(await versions.listSiteLanguages(siteId)).toMatchObject({
      blocked: 'pages',
      versions: [{ online: false }],
    });
    expect(
      (await versions.publicSiteLanguages(handle, snapshot('x', true), 'en')).languages
    ).toEqual([]);
  });
});
