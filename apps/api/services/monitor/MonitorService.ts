import { randomUUID } from 'crypto';

import { monitorSnapshotSchema, type KeywordArticlesResult } from '@gruenerator/contracts';

import { monitorSnapshots, type MonitorSnapshotRow } from '../../database/schema/monitor.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { toError } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import { deleteCachedKey, getCachedJson, setCachedJson } from '../../utils/redis/jsonCache.js';
import { refreshLagebild } from '../briefing/lagebild.js';
import { classifyArticles } from '../nlp/nlpClient.js';

import { collectArticles } from './MonitorCollectorService.js';
import { getEntitySummary } from './MonitorSummaryService.js';
import { getPolitProPolls } from './PolitProService.js';
import { pickTrendsForLocale, scrapeTrendsByLocale } from './TwitterTrendsScraper.js';
import { MONITOR_LOCALES, TOPIC_CATEGORIES } from './types.js';
import { WATCHER_ENTITIES, getEntityForLocale } from './watcherEntities.js';

import type {
  KeywordEntry,
  SocialTrend,
  MonitorArticle,
  MonitorLand,
  MonitorLocale,
  MonitorSnapshot,
  TopicCategory,
  TopicScore,
  NlpClassificationResult,
} from './types.js';

const log = createLogger('MonitorService');

const REDIS_TTL_SECONDS = 7200;
/** Every reader looks at the last 25h; a week of slack, then rows go. */
const ARTICLE_RETENTION_DAYS = 7;
const KEYWORD_ARTICLES_TOP_N = 10;
const KEYWORD_ARTICLES_MIN_MATCHES = 2;

export function snapshotCacheKey(locale?: MonitorLocale): string {
  return locale ? `monitor:latest:${locale}` : 'monitor:latest';
}

function db() {
  return getPostgresInstance();
}

// ─── Snapshot building (from classified articles only) ───────────────

/** Score every topic by its articles' primary-topic relevance; unclassified articles are skipped. */
export function scoreTopics(articles: MonitorArticle[]): TopicScore[] {
  const topicMap = new Map<TopicCategory, { score: number; articles: MonitorArticle[] }>();
  for (const cat of TOPIC_CATEGORIES) {
    topicMap.set(cat, { score: 0, articles: [] });
  }

  for (const article of articles) {
    if (!article.primaryTopic) continue;
    const entry = topicMap.get(article.primaryTopic);
    if (entry) {
      entry.score += article.topics[article.primaryTopic] ?? 0;
      entry.articles.push(article);
    }
  }

  return TOPIC_CATEGORIES.map((cat) => {
    const entry = topicMap.get(cat)!;
    const sorted = entry.articles.sort((a, b) => (b.topics[cat] ?? 0) - (a.topics[cat] ?? 0));
    return {
      topic: cat,
      score: Math.round(entry.score * 10) / 10,
      articleCount: entry.articles.length,
      topArticles: sorted.slice(0, 10),
    };
  }).sort((a, b) => b.score - a.score);
}

function buildSnapshot(
  classifiedArticles: MonitorArticle[],
  allArticlesCount: number,
  sources: string[],
  keywords: KeywordEntry[] = [],
  socialTrends: SocialTrend[] = [],
  locale?: MonitorLocale
): MonitorSnapshot {
  const filtered = locale
    ? classifiedArticles.filter((a) => a.locale === locale)
    : classifiedArticles;

  const topics = scoreTopics(filtered);

  const deCount = classifiedArticles.filter((a) => a.locale === 'de').length;
  const atCount = classifiedArticles.filter((a) => a.locale === 'at').length;

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    topics,
    keywords,
    socialTrends,
    totalArticles: filtered.length,
    sources: [...new Set(locale ? filtered.map((a) => a.source) : sources)],
    articlesByLocale: { de: deCount, at: atCount },
  };
}

// ─── Refresh pipeline ────────────────────────────────────────────────

export async function refreshMonitor(): Promise<MonitorSnapshot> {
  log.info('Starting monitor refresh...');
  const startTime = Date.now();

  const collected = await collectArticles(24);
  if (collected.length === 0) {
    throw new Error('No articles collected from any source');
  }

  const nlpInput = collected.map((item) => ({
    id: item.url,
    title: item.title,
    text: item.excerpt,
  }));

  const [classifications, trendsByLocale] = await Promise.all([
    classifyArticles<TopicCategory>(nlpInput),
    scrapeTrendsByLocale(),
  ]);
  if (classifications.length === 0) {
    throw new Error('NLP service returned no results');
  }

  const classMap = new Map<string, NlpClassificationResult>();
  for (const c of classifications) {
    classMap.set(c.id, c);
  }

  // Build all articles (for DB) and classified subset (for snapshot)
  const allArticles: MonitorArticle[] = [];
  const classifiedArticles: MonitorArticle[] = [];
  for (const item of collected) {
    const classification = classMap.get(item.url);
    const article: MonitorArticle = {
      url: item.url,
      title: item.title,
      source: item.source,
      publishedAt: item.publishedAt,
      excerpt: item.excerpt,
      locale: item.locale,
      topics: classification?.topics ?? {},
      primaryTopic: classification?.primaryTopic ?? null,
      topNouns: classification?.topNouns ?? [],
      lands: item.lands,
    };
    allArticles.push(article);
    if (classification?.primaryTopic) {
      classifiedArticles.push(article);
    }
  }

  // Aggregate keywords from per-article top nouns
  const nounAggregator = new Map<string, number>();
  for (const article of allArticles) {
    for (const { noun, count } of article.topNouns ?? []) {
      nounAggregator.set(noun, (nounAggregator.get(noun) ?? 0) + count);
    }
  }
  const keywords: KeywordEntry[] = [...nounAggregator.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([keyword, count]) => {
      const labels = classifiedArticles.find((a) => a.topNouns?.some((n) => n.noun === keyword));
      return { keyword, count, topic: labels?.primaryTopic ?? null };
    });

  const sources = [...new Set(collected.map((c) => c.source))];
  // The locale-less snapshot keeps the German trends, as it always did; the
  // per-locale snapshots below pick their own list out of trendsByLocale.
  const snapshot = buildSnapshot(
    classifiedArticles,
    allArticles.length,
    sources,
    keywords,
    trendsByLocale.de
  );

  // Store articles in normalized table + snapshot aggregates
  await Promise.all([
    upsertArticles(allArticles),
    saveSnapshotAggregates(snapshot, trendsByLocale),
  ]);

  // Not awaited: the first run after a long gap may delete a large backlog.
  void pruneOldArticles();

  // Cache snapshot in Redis. Non-fatal: DB still has canonical data, but a
  // failure here means /monitor/latest pays the rebuild cost on every request.
  await setCachedJson(snapshotCacheKey(), snapshot, REDIS_TTL_SECONDS);

  // Drop stale per-locale snapshots; the warm tasks below rebuild and re-cache them.
  await Promise.all(MONITOR_LOCALES.map((loc) => deleteCachedKey(snapshotCacheKey(loc))));

  const warmTasks: Array<{ name: string; run: () => Promise<unknown> }> = [];

  warmTasks.push({ name: 'polls:de', run: () => getPolitProPolls('deutschland') });
  warmTasks.push({ name: 'polls:at', run: () => getPolitProPolls('oesterreich') });

  for (const entity of WATCHER_ENTITIES) {
    warmTasks.push({
      name: `entity-summary:${entity.id}/${entity.locale}`,
      run: async () => {
        const articles = await searchArticlesByKeywords(
          entity.keywords,
          entity.locale,
          50,
          entity.excludePatterns
        );
        const summary = await getEntitySummary(entity, articles, entity.locale);
        // The Tagesbriefing's shared Lagebild rides on the summary just warmed
        // (no second summary run), and is never built on a login.
        if (getEntityForLocale(entity.locale).id === entity.id) {
          const localeSnapshot = await getLatestSnapshot(entity.locale);
          await refreshLagebild({
            locale: entity.locale,
            partySummary: summary.summary || null,
            partyArticles: articles,
            topics: localeSnapshot?.topics ?? [],
          });
        }
        return summary;
      },
    });
  }

  // Run warmers in parallel, but don't block the refresh response. Aggregate
  // failures into a single structured ERROR so a single watch on logs catches
  // any background regression instead of 13 independent WARN lines.
  void Promise.allSettled(warmTasks.map((t) => t.run())).then((results) => {
    const failures = results
      .map((r, i) =>
        r.status === 'rejected' ? { name: warmTasks[i].name, reason: r.reason as unknown } : null
      )
      .filter((x): x is { name: string; reason: unknown } => x !== null);

    if (failures.length === 0) {
      log.info(`Background warm: ${warmTasks.length}/${warmTasks.length} succeeded`);
      return;
    }

    const detail = failures.map((f) => `${f.name}: ${toError(f.reason).message}`).join('; ');
    log.error(`Background warm: ${failures.length}/${warmTasks.length} failed — ${detail}`);
  });

  const durationMs = Date.now() - startTime;
  log.info(
    `Monitor refresh: ${allArticles.length} total, ${classifiedArticles.length} classified, ${keywords.length} keywords (${durationMs}ms)`
  );

  return snapshot;
}

// ─── Daily scrape jobs (Instagram, run separately from hourly refresh) ──

export async function refreshInstagram(): Promise<number> {
  const { scrapeInstagramAccounts } = await import('./SocialMediaScraper.js');
  log.info('Starting Instagram scrape (daily)...');
  const startTime = Date.now();

  const allPosts = await scrapeInstagramAccounts();
  // Only store posts from the last 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const posts = allPosts.filter((p) => {
    if (!p.publishedAt) return true;
    return new Date(p.publishedAt) > sevenDaysAgo;
  });
  if (posts.length > 0) {
    const articles = posts.map((p) => ({
      url: p.url,
      title: p.title,
      source: p.source,
      publishedAt: p.publishedAt,
      excerpt: p.excerpt,
      locale: p.locale,
      topics: {},
      primaryTopic: null,
    }));
    await upsertArticles(articles);
  }

  log.info(`Instagram scrape done: ${posts.length} posts (${Date.now() - startTime}ms)`);
  return posts.length;
}

// ─── Article storage (normalized table) ──────────────────────────────

async function upsertArticles(articles: MonitorArticle[]): Promise<void> {
  if (articles.length === 0) return;

  try {
    // Batch upsert: insert new articles, update last_seen_at for existing ones
    const values = articles.map((a) => [
      a.url,
      a.title,
      a.excerpt,
      a.source,
      a.locale,
      a.publishedAt,
      a.primaryTopic,
      JSON.stringify(a.topics),
      JSON.stringify(a.topNouns ?? []),
      a.lands ?? [],
    ]);

    // Build batch VALUES clause
    const placeholders: string[] = [];
    const params: unknown[] = [];
    for (let i = 0; i < values.length; i++) {
      const offset = i * 10;
      placeholders.push(
        `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}::timestamptz, $${offset + 7}, $${offset + 8}::jsonb, $${offset + 9}::jsonb, $${offset + 10}::text[])`
      );
      params.push(...values[i]);
    }

    await db().query(
      `INSERT INTO monitor_articles (url, title, excerpt, source, locale, published_at, primary_topic, topic_scores, top_nouns, lands)
       VALUES ${placeholders.join(', ')}
       ON CONFLICT (url) DO UPDATE SET
         title = EXCLUDED.title,
         lands = EXCLUDED.lands,
         excerpt = EXCLUDED.excerpt,
         primary_topic = EXCLUDED.primary_topic,
         topic_scores = EXCLUDED.topic_scores,
         top_nouns = EXCLUDED.top_nouns,
         last_seen_at = now()`,
      params
    );

    log.info(`Upserted ${articles.length} articles into monitor_articles`);
  } catch (error) {
    log.error(`Failed to upsert articles: ${toError(error).message}`);
    throw error;
  }
}

export async function pruneOldArticles(): Promise<void> {
  try {
    const rows = await db().query(
      `WITH deleted AS (
         DELETE FROM monitor_articles
         WHERE last_seen_at < now() - make_interval(days => $1)
         RETURNING 1
       )
       SELECT count(*)::int AS count FROM deleted`,
      [ARTICLE_RETENTION_DAYS]
    );
    log.info(`Pruned ${Number(rows[0]?.count ?? 0)} monitor articles`);
  } catch (error) {
    log.warn(`Article prune failed (non-fatal): ${toError(error).message}`);
  }
}

async function saveSnapshotAggregates(
  snapshot: MonitorSnapshot,
  trendsByLocale: Record<MonitorLocale, SocialTrend[]>
): Promise<void> {
  try {
    // Drizzle typed insert: the column set is checked against the schema, so a
    // reference to a non-existent column (the bug that broke this table before)
    // is now a compile error rather than a runtime PG 42703.
    await getDrizzleInstance().insert(monitorSnapshots).values({
      id: snapshot.id,
      created_at: snapshot.createdAt,
      total_articles: snapshot.totalArticles,
      sources: snapshot.sources,
      topic_scores: snapshot.topics,
      keywords: snapshot.keywords,
      social_trends: snapshot.socialTrends,
      social_trends_by_locale: trendsByLocale,
    });
  } catch (error) {
    log.error(`Failed to save snapshot: ${toError(error).message}`);
    throw error;
  }
}

// ─── Read: snapshot (cached) ─────────────────────────────────────────

export async function getLatestSnapshot(locale?: MonitorLocale): Promise<MonitorSnapshot | null> {
  // Try Redis cache first (global and per-locale keys; refresh invalidates both)
  const cached = await getCachedJson(snapshotCacheKey(locale), monitorSnapshotSchema);
  if (cached) return cached;

  // Rebuild from DB
  try {
    const rows = await db().query<MonitorSnapshotRow>(
      'SELECT * FROM monitor_snapshots ORDER BY created_at DESC LIMIT 1'
    );
    const row = rows[0];
    if (!row) return null;

    const snapshot: MonitorSnapshot = {
      id: row.id,
      createdAt: row.created_at,
      topics: row.topic_scores,
      keywords: row.keywords ?? [],
      socialTrends: row.social_trends ?? [],
      totalArticles: row.total_articles,
      sources: row.sources,
      articlesByLocale: { de: 0, at: 0 },
    };

    // Get locale counts from articles table
    try {
      const counts = await db().query(
        `SELECT locale, count(*)::int as count FROM monitor_articles
         WHERE last_seen_at > now() - interval '25 hours'
         GROUP BY locale`
      );
      for (const r of counts) {
        const loc = r.locale as string;
        const cnt = r.count as number;
        if (loc === 'de') snapshot.articlesByLocale.de = cnt;
        if (loc === 'at') snapshot.articlesByLocale.at = cnt;
      }
    } catch (error) {
      log.warn(`Failed to load locale article counts: ${toError(error).message}`);
    }

    if (locale) {
      // Rebuild filtered: get classified articles for this locale from DB
      const localeArticles = await db().query(
        `SELECT url, title, excerpt, source, locale, published_at, primary_topic, topic_scores
         FROM monitor_articles
         WHERE locale = $1 AND primary_topic IS NOT NULL AND last_seen_at > now() - interval '25 hours'
         ORDER BY published_at DESC NULLS LAST`,
        [locale]
      );
      const articles = localeArticles.map(rowToArticle);
      const localeKeywords = await getKeywordsByLocale(locale);
      const localeSnapshot = buildSnapshot(
        articles,
        articles.length,
        snapshot.sources,
        localeKeywords,
        pickTrendsForLocale(row.social_trends_by_locale, row.social_trends, locale),
        locale
      );
      await setCachedJson(snapshotCacheKey(locale), localeSnapshot, REDIS_TTL_SECONDS);
      return localeSnapshot;
    }

    // Cache for next time
    await setCachedJson(snapshotCacheKey(), snapshot, REDIS_TTL_SECONDS);

    return snapshot;
  } catch (error) {
    log.error(`Failed to fetch snapshot: ${toError(error).message}`);
    return null;
  }
}

// ─── Read: keywords by locale (aggregated from per-article nouns) ────

export async function getKeywordsByLocale(
  locale: MonitorLocale,
  limit = 50
): Promise<KeywordEntry[]> {
  try {
    const rows = await db().query(
      `SELECT
         noun->>'noun' as keyword,
         SUM((noun->>'count')::int) as total_count
       FROM monitor_articles,
            jsonb_array_elements(top_nouns) as noun
       WHERE locale = $1
         AND (published_at > now() - interval '25 hours' OR (published_at IS NULL AND last_seen_at > now() - interval '25 hours'))
         AND jsonb_array_length(top_nouns) > 0
       GROUP BY noun->>'noun'
       ORDER BY total_count DESC
       LIMIT $2`,
      [locale, limit]
    );

    return rows.map((r: Record<string, unknown>) => ({
      keyword: r.keyword as string,
      count: Number(r.total_count),
      topic: null,
    }));
  } catch (error) {
    log.error(`Failed to get keywords by locale: ${error}`);
    return [];
  }
}

// ─── Read: articles where the top keywords cluster (no LLM) ──────────

/**
 * Ranks the last 25h by how many of the locale's top keywords an article's
 * `top_nouns` contain, then by their summed counts. Counting distinct keywords
 * first keeps title-only RSS rows competitive with Event Registry bodies.
 */
export async function getKeywordArticles(
  locale: MonitorLocale,
  limit = 9
): Promise<KeywordArticlesResult> {
  const keywords = (await getKeywordsByLocale(locale, KEYWORD_ARTICLES_TOP_N)).map(
    (k) => k.keyword
  );
  if (keywords.length === 0) return { keywords, articles: [] };

  const rows = await db().query(
    `SELECT a.url, a.title, a.excerpt, a.source, a.locale, a.published_at, a.primary_topic, a.topic_scores,
            array_agg(noun->>'noun' ORDER BY (noun->>'count')::int DESC) AS matched_keywords
     FROM monitor_articles a,
          jsonb_array_elements(a.top_nouns) AS noun
     WHERE a.locale = $1
       AND (a.published_at > now() - interval '25 hours' OR (a.published_at IS NULL AND a.last_seen_at > now() - interval '25 hours'))
       AND noun->>'noun' = ANY($2)
     GROUP BY a.id
     HAVING count(DISTINCT noun->>'noun') >= $3
     ORDER BY count(DISTINCT noun->>'noun') DESC,
              SUM((noun->>'count')::int) DESC,
              a.published_at DESC NULLS LAST
     LIMIT $4`,
    [locale, keywords, KEYWORD_ARTICLES_MIN_MATCHES, limit]
  );

  return {
    keywords,
    articles: rows.map((r: Record<string, unknown>) => ({
      ...rowToArticle(r),
      matchedKeywords: r.matched_keywords as string[],
    })),
  };
}

// ─── Read: history ───────────────────────────────────────────────────

export async function getHistory(days = 7): Promise<Array<{ date: string; topics: TopicScore[] }>> {
  try {
    const rows = await db().query(
      `SELECT DISTINCT ON (date_trunc('day', created_at))
         created_at, topic_scores
       FROM monitor_snapshots
       WHERE created_at > now() - make_interval(days => $1)
       ORDER BY date_trunc('day', created_at) DESC, created_at DESC`,
      [days]
    );

    return rows.map((row: Record<string, unknown>) => ({
      date: new Date(row.created_at as string).toISOString().slice(0, 10),
      topics: row.topic_scores as TopicScore[],
    }));
  } catch (error) {
    log.error(`Failed to fetch history: ${error}`);
    return [];
  }
}

// ─── Read: articles by combinable filters ────────────────────────────

/** `monitor_articles` keeps a week; a wider window would promise rows that are gone. */
export const MAX_ARTICLE_WINDOW_HOURS = ARTICLE_RETENTION_DAYS * 24;
/** The window every reader used before it became a parameter. */
const DEFAULT_ARTICLE_WINDOW_HOURS = 25;

function articleWindowSql(ref: string): string {
  return `(published_at > now() - make_interval(hours => ${ref}) OR (published_at IS NULL AND last_seen_at > now() - make_interval(hours => ${ref})))`;
}

function articleWindowHours(sinceHours: number | undefined): number {
  const hours = Math.round(sinceHours ?? DEFAULT_ARTICLE_WINDOW_HOURS);
  return Math.min(Math.max(hours, 1), MAX_ARTICLE_WINDOW_HOURS);
}

/** LIKE matches `%`, `_` and the escape character literally: the text may come from a model. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export interface ArticleFilter {
  locale?: MonitorLocale;
  topic?: TopicCategory;
  /** Substring of title or excerpt, matched literally. */
  query?: string;
  /** Bundesland tagged at ingest (`monitor_articles.lands`, `laender.ts`). */
  land?: MonitorLand;
  /** Hours back from now; default 25, capped at the retention (`MAX_ARTICLE_WINDOW_HOURS`). */
  sinceHours?: number;
  limit?: number;
}

/**
 * The one query behind the topic and search readers and the chat tool
 * `briefing_lesen`: every filter optional, all of them combinable. With a topic
 * the strongest articles of that topic come first, otherwise the newest.
 *
 * Throws, unlike the HTTP wrappers below: a caller that must not show a failed
 * read as „no articles" has to see the failure.
 */
export async function findArticles(filter: ArticleFilter): Promise<MonitorArticle[]> {
  const params: unknown[] = [articleWindowHours(filter.sinceHours)];
  const conditions = [articleWindowSql('$1')];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  const topicRef = filter.topic ? bind(filter.topic) : null;
  if (topicRef) conditions.push(`primary_topic = ${topicRef}`);
  if (filter.query) {
    const ref = bind(`%${escapeLike(filter.query)}%`);
    conditions.push(`(title ILIKE ${ref} ESCAPE '\\' OR excerpt ILIKE ${ref} ESCAPE '\\')`);
  }
  if (filter.locale) conditions.push(`locale = ${bind(filter.locale)}`);
  if (filter.land) conditions.push(`${bind(filter.land)} = ANY(lands)`);
  const limitRef = bind(filter.limit ?? 50);
  const topicOrder = topicRef ? `(topic_scores->>${topicRef})::float DESC NULLS LAST, ` : '';

  const rows = await db().query(
    `SELECT url, title, excerpt, source, locale, published_at, primary_topic, topic_scores
     FROM monitor_articles
     WHERE ${conditions.join(' AND ')}
     ORDER BY ${topicOrder}published_at DESC NULLS LAST
     LIMIT ${limitRef}`,
    params
  );
  return rows.map(rowToArticle);
}

// ─── Read: topic articles ────────────────────────────────────────────

export async function getTopicArticles(
  topic: TopicCategory,
  limit = 20,
  locale?: MonitorLocale
): Promise<MonitorArticle[]> {
  try {
    return await findArticles({ topic, limit, ...(locale && { locale }) });
  } catch (error) {
    log.error(`Failed to fetch topic articles: ${error}`);
    return [];
  }
}

// ─── Read: search (watcher) ──────────────────────────────────────────

export async function searchArticles(
  query: string,
  locale?: MonitorLocale,
  limit = 50
): Promise<MonitorArticle[]> {
  try {
    return await findArticles({ query, limit, ...(locale && { locale }) });
  } catch (error) {
    log.error(`Failed to search articles: ${error}`);
    return [];
  }
}

// ─── Read: search by keyword array (entity watcher) ─────────────────

export async function searchArticlesByKeywords(
  keywords: string[],
  locale?: MonitorLocale,
  limit = 50,
  excludePatterns: string[] = [],
  sinceHours = DEFAULT_ARTICLE_WINDOW_HOURS
): Promise<MonitorArticle[]> {
  if (keywords.length === 0) return [];

  try {
    const patterns = keywords.map((k) => `%${k}%`);
    const conditions = [`(title ILIKE ANY($1) OR excerpt ILIKE ANY($1))`, articleWindowSql('$2')];
    const params: unknown[] = [patterns, articleWindowHours(sinceHours)];

    // Exclude false-positive patterns (e.g. "grünes Licht", "grünen Tisch")
    if (excludePatterns.length > 0) {
      const excludeIlike = excludePatterns.map((p) => `%${p}%`);
      params.push(excludeIlike);
      conditions.push(
        `NOT (title ILIKE ANY($${params.length}) OR excerpt ILIKE ANY($${params.length}))`
      );
    }

    if (locale) {
      params.push(locale);
      conditions.push(`locale = $${params.length}`);
    }

    params.push(limit);
    const rows = await db().query(
      `SELECT url, title, excerpt, source, locale, published_at, primary_topic, topic_scores
       FROM monitor_articles
       WHERE ${conditions.join(' AND ')}
       ORDER BY published_at DESC NULLS LAST
       LIMIT $${params.length}`,
      params
    );

    return rows.map(rowToArticle);
  } catch (error) {
    log.error(`Failed to search by keywords: ${error}`);
    return [];
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * A `monitor_articles` row as the contract's article. `pg` hands `timestamptz`
 * over as a `Date`; every reader in-process expects the ISO string.
 */
export function rowToArticle(row: Record<string, unknown>): MonitorArticle {
  return {
    url: row.url as string,
    title: row.title as string,
    excerpt: (row.excerpt as string) || '',
    source: row.source as string,
    locale: row.locale as MonitorLocale,
    publishedAt: row.published_at
      ? new Date(row.published_at as Date | string).toISOString()
      : null,
    primaryTopic: (row.primary_topic as TopicCategory) || null,
    topics: (row.topic_scores as Record<string, number>) || {},
  };
}
