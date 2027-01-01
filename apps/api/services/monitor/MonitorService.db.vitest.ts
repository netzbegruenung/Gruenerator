/**
 * Keyword-article ranking and the monitor_articles retention against a real
 * PostgreSQL. Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests");
 * creates and drops its own database like trashSchema.db.vitest.ts.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

let pool: pg.Pool;
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (sql: string, params?: unknown[]) => (await pool.query(sql, params)).rows,
  }),
}));
const {
  findArticles,
  getKeywordArticles,
  getTopicArticles,
  pruneOldArticles,
  searchArticles,
  searchArticlesByKeywords,
} = await import('./MonitorService.js');

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
vi.setConfig({ testTimeout: 30_000 });

async function insert(
  url: string,
  nouns: Array<[string, number]>,
  opts: { locale?: string; hoursAgo?: number; lastSeenDaysAgo?: number } = {}
) {
  await pool.query(
    `INSERT INTO monitor_articles (url, title, source, locale, published_at, top_nouns, last_seen_at)
     VALUES ($1, $1, 'Quelle', $2, now() - make_interval(hours => $3), $4::jsonb,
             now() - make_interval(days => $5))`,
    [
      url,
      opts.locale ?? 'de',
      opts.hoursAgo ?? 1,
      JSON.stringify(nouns.map(([noun, count]) => ({ noun, count }))),
      opts.lastSeenDaysAgo ?? 0,
    ]
  );
}

async function insertArticle(
  url: string,
  opts: {
    title?: string;
    excerpt?: string;
    locale?: string;
    topic?: string | null;
    topicScore?: number;
    lands?: string[];
    hoursAgo?: number;
  } = {}
) {
  const topic = opts.topic ?? null;
  await pool.query(
    `INSERT INTO monitor_articles
       (url, title, excerpt, source, locale, published_at, primary_topic, topic_scores, lands)
     VALUES ($1, $2, $3, 'Quelle', $4, now() - make_interval(hours => $5), $6, $7::jsonb, $8)`,
    [
      url,
      opts.title ?? url,
      opts.excerpt ?? '',
      opts.locale ?? 'de',
      opts.hoursAgo ?? 1,
      topic,
      JSON.stringify(topic ? { [topic]: opts.topicScore ?? 0.5 } : {}),
      opts.lands ?? [],
    ]
  );
}

describe.skipIf(!url)('monitor_articles readers', () => {
  const dbName = `monitor_articles_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM monitor_articles');
  });

  it('ranks by distinct top keywords first, then by their summed counts', async () => {
    await insert('two-heavy', [
      ['Wehrpflicht', 5],
      ['Bundeswehr', 4],
    ]);
    await insert('three-light', [
      ['Wehrpflicht', 1],
      ['Bundeswehr', 1],
      ['Haushalt', 1],
    ]);
    await insert('one-only', [['Wehrpflicht', 20]]);
    await insert(
      'austrian',
      [
        ['Wehrpflicht', 9],
        ['Bundeswehr', 9],
      ],
      { locale: 'at' }
    );
    await insert(
      'stale',
      [
        ['Wehrpflicht', 9],
        ['Bundeswehr', 9],
      ],
      { hoursAgo: 48 }
    );

    const result = await getKeywordArticles('de');

    expect(result.keywords.slice(0, 3)).toEqual(['Wehrpflicht', 'Bundeswehr', 'Haushalt']);
    expect(result.articles.map((a) => a.url)).toEqual(['three-light', 'two-heavy']);
    expect(result.articles[1]!.matchedKeywords).toEqual(['Wehrpflicht', 'Bundeswehr']);
  });

  it('findArticles combines topic, text, locale and Land; a topic sorts by its score', async () => {
    const lands = ['nordrhein-westfalen'];
    await insertArticle('weak', {
      title: 'Mieten in Köln',
      topic: 'wohnen',
      topicScore: 0.4,
      lands,
    });
    await insertArticle('strong', {
      title: 'Mieten steigen',
      topic: 'wohnen',
      topicScore: 0.9,
      lands,
    });
    await insertArticle('other-topic', { title: 'Mieten und Verkehr', topic: 'mobilitaet', lands });
    await insertArticle('other-land', {
      title: 'Mieten in Kassel',
      topic: 'wohnen',
      lands: ['hessen'],
    });
    await insertArticle('austrian', {
      title: 'Mieten in Graz',
      topic: 'wohnen',
      locale: 'at',
      lands,
    });
    await insertArticle('no-match', { title: 'Wohngeld', topic: 'wohnen', lands });

    const articles = await findArticles({
      topic: 'wohnen',
      query: 'mieten',
      locale: 'de',
      land: 'nordrhein-westfalen',
    });

    expect(articles.map((a) => a.url)).toEqual(['strong', 'weak']);
    // pg returns timestamptz as Date; briefing_lesen slices the ISO string.
    expect(articles[0]!.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('findArticles reaches back as far as asked, never past the retention', async () => {
    await insertArticle('today', { hoursAgo: 2 });
    await insertArticle('two-days', { hoursAgo: 48 });
    await insertArticle('eight-days', { hoursAgo: 8 * 24 });

    const urls = async (sinceHours?: number) =>
      (await findArticles(sinceHours === undefined ? {} : { sinceHours })).map((a) => a.url).sort();

    expect(await urls()).toEqual(['today']);
    expect(await urls(72)).toEqual(['today', 'two-days']);
    expect(await urls(10 * 24)).toEqual(['today', 'two-days']);
  });

  it('findArticles matches LIKE wildcards in the text literally', async () => {
    await insertArticle('percent', { title: '100% Ökostrom bis 2030' });
    await insertArticle('plain', { title: '100 Windräder genehmigt' });
    await insertArticle('underscore', { excerpt: 'Tag snake_case im Text' });

    expect((await findArticles({ query: '100%' })).map((a) => a.url)).toEqual(['percent']);
    expect((await findArticles({ query: '_' })).map((a) => a.url)).toEqual(['underscore']);
  });

  it('keeps the topic and search wrappers and the keyword window as before', async () => {
    await insertArticle('topic-hit', { title: 'Grüne fordern Klimageld', topic: 'klima' });
    await insertArticle('old-hit', {
      title: 'Die Grünen im Landtag',
      topic: 'klima',
      hoursAgo: 48,
    });

    expect((await getTopicArticles('klima', 20, 'de')).map((a) => a.url)).toEqual(['topic-hit']);
    expect((await searchArticles('klimageld', 'de')).map((a) => a.url)).toEqual(['topic-hit']);
    expect((await searchArticlesByKeywords(['grüne'], 'de')).map((a) => a.url)).toEqual([
      'topic-hit',
    ]);
    expect(
      (await searchArticlesByKeywords(['grüne'], 'de', 50, [], 72)).map((a) => a.url).sort()
    ).toEqual(['old-hit', 'topic-hit']);
  });

  it('prunes rows unseen for more than a week and keeps the rest', async () => {
    await insert('old', [], { lastSeenDaysAgo: 8 });
    await insert('recent', [], { lastSeenDaysAgo: 6 });

    await pruneOldArticles();

    const rows = await pool.query<{ url: string }>('SELECT url FROM monitor_articles');
    expect(rows.rows.map((r) => r.url)).toEqual(['recent']);
  });
});
