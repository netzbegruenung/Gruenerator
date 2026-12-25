import { ApifyClient } from 'apify-client';

import { env } from '../../../config/env.js';
import {
  GRUENEN_SOCIAL_ACCOUNTS,
  type GruenenAccountKind,
} from '../../../config/gruenenSocialAccounts.js';
import { LV_SOCIAL_ACCOUNTS } from '../../../config/landesverbaendeSocialAccounts.js';
import { getQdrantInstance } from '../../../database/services/QdrantService/index.js';
import { createLogger } from '../../../utils/logger.js';
import { mistralEmbeddingService } from '../../mistral/index.js';
import { fetchInstagramPosts } from '../utils/apifyInstagram.js';

const log = createLogger('SocialMediaExamplesScraper');

const FACEBOOK_ACTOR = 'apify/facebook-posts-scraper';
const DEFAULT_WAIT_SECS = 180;
// Daily run: only the last few days, a handful of posts per account (cost control).
const DEFAULT_MAX_POSTS_PER_ACCOUNT = 10;
// Two days: a daily run then overlaps by one day, and posts are deduplicated by
// URL anyway — every extra day of window is paid again.
const DEFAULT_SINCE_DAYS = 2;
/**
 * Hard cap on fetched posts per run, across all accounts (Apify bills per result).
 * The Apify account is capped at 30 USD/month and shared with the monitor, the
 * LV thumbnails and board sources. Measured 2026-12: Instagram 2.30 USD, Facebook
 * 4.03 USD per 1000 results → 190 results cost at most ~0.77 USD, ~23 USD/month
 * for a daily run even if every result were a Facebook post.
 */
export const MAX_RESULTS_PER_RUN = 190;

type Platform = 'instagram' | 'facebook';
type CountryCode = 'DE' | 'AT';

interface AccountConfig {
  handle: string;
  platform: Platform;
  country: CountryCode;
  /** Set for per-LV accounts; absent for federal/AT accounts. */
  landesverband?: string;
  kind: GruenenAccountKind;
}

interface ScrapeResult {
  stored: number;
  updated: number;
  skipped: number;
  fetchErrors: number;
  errors: number;
}

interface RawPost {
  url: string;
  content: string;
  publishedAt: string | null;
  sourceAccount: string;
}

/**
 * Normalises an Apify date (ISO string, unix seconds or milliseconds, numeric
 * string) to an ISO-8601 UTC string. Returns null for anything invalid, so a
 * bad value never lands in the `published_at` datetime index.
 */
export function normalizePublishedAt(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  let date: Date;
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())
        ? Number(value)
        : null;
  if (numeric !== null) {
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    // Below 1e11 it is seconds (until year 5138); above it milliseconds.
    date = new Date(numeric < 1e11 ? numeric * 1000 : numeric);
  } else if (typeof value === 'string') {
    date = new Date(value);
  } else {
    return null;
  }
  const time = date.getTime();
  // Reject unparseable dates and implausible ones (before 2004, more than a day ahead).
  if (Number.isNaN(time) || time < Date.UTC(2004, 0, 1) || time > Date.now() + 86_400_000) {
    return null;
  }
  return date.toISOString();
}

/**
 * Union of the roster in `gruenenSocialAccounts.ts` (federal, Fraktion, Jugend, persons, AT; no `landesverband`) + per-LV accounts (from
 * `landesverbaendeSocialAccounts.ts`). Optional `landesverband` filter
 * narrows to a single LV for targeted re-scrapes — federal accounts are
 * excluded when the filter is active because they have no LV ownership.
 */
export function getScrapeTargets(
  opts: { landesverband?: string; federalOnly?: boolean } = {}
): AccountConfig[] {
  const lvTargets: AccountConfig[] = LV_SOCIAL_ACCOUNTS.map((acc) => ({
    handle: acc.handle,
    platform: acc.platform,
    country: acc.country,
    landesverband: acc.lv,
    kind: 'landesverband',
  }));
  const rosterTargets: AccountConfig[] = GRUENEN_SOCIAL_ACCOUNTS.map((acc) => ({
    handle: acc.handle,
    platform: acc.platform,
    country: acc.country,
    kind: acc.kind,
    ...(acc.lv !== undefined && { landesverband: acc.lv }),
  }));
  const all = [...rosterTargets, ...lvTargets];
  if (opts.landesverband !== undefined) {
    return all.filter((t) => t.landesverband === opts.landesverband);
  }
  // Gegenstück zum LV-Filter: die Bundes-Accounts allein. Ohne diesen Zweig
  // war der AT-Account `diegruenen` nur über einen Komplettlauf erreichbar —
  // also nur, indem man jeden LV gleich mitbezahlt.
  if (opts.federalOnly === true) {
    return all.filter((t) => t.landesverband === undefined);
  }
  return all;
}

function getClient(): ApifyClient | null {
  const token = env.APIFY_TOKEN;
  if (!token) return null;
  return new ApifyClient({ token });
}

async function fetchInstagramExamples(
  client: ApifyClient,
  handle: string,
  maxItems: number,
  since: string
): Promise<RawPost[]> {
  const posts = await fetchInstagramPosts(client, handle, {
    resultsLimit: maxItems,
    onlyPostsNewerThan: since,
  });
  return posts.map((post) => ({
    url: post.url,
    content: post.caption,
    publishedAt: normalizePublishedAt(post.publishedAt),
    sourceAccount: post.sourceAccount,
  }));
}

async function fetchFacebookPosts(
  client: ApifyClient,
  handle: string,
  maxItems: number,
  since: string
): Promise<RawPost[]> {
  const run = await client.actor(FACEBOOK_ACTOR).call(
    {
      startUrls: [{ url: `https://www.facebook.com/${handle}` }],
      resultsLimit: maxItems,
      onlyPostsNewerThan: since,
    },
    { waitSecs: DEFAULT_WAIT_SECS }
  );

  const { items } = await client.dataset(run.defaultDatasetId).listItems();
  const posts: RawPost[] = [];

  for (const item of items) {
    const post = item as Record<string, unknown>;
    const text = (post.text || post.message || post.postText || '') as string;
    const postUrl = (post.url || post.postUrl || null) as string | null;

    if (!postUrl || !text || text.length < 20) continue;

    posts.push({
      url: postUrl,
      content: text,
      publishedAt: normalizePublishedAt(post.time ?? post.timestamp ?? post.date),
      sourceAccount: handle,
    });
  }

  return posts;
}

async function scrapeAccount(
  client: ApifyClient,
  account: AccountConfig,
  maxPosts: number,
  since: string
): Promise<RawPost[]> {
  const fetcher = account.platform === 'instagram' ? fetchInstagramExamples : fetchFacebookPosts;
  return fetcher(client, account.handle, maxPosts, since);
}

export async function scrapeAndIndexSocialMedia(
  options: {
    forceUpdate?: boolean;
    /** Restrict scrape to a single Landesverband short code (e.g. 'BE'). */
    landesverband?: string;
    /** Restrict scrape to the federal accounts (DE + AT Bundesverband). */
    federalOnly?: boolean;
    /** Override max posts fetched per account (default 10). */
    maxPostsPerAccount?: number;
    /** ISO date (YYYY-MM-DD): only posts newer than this. Default: 3 days ago. */
    since?: string;
    /** Hard cap on fetched posts across all accounts (default MAX_RESULTS_PER_RUN). */
    maxResultsPerRun?: number;
    /**
     * Restrict scrape to specific platforms. Use when an account's FB page
     * is private (Apify returns an `error: "not_available"` row) so re-runs
     * don't burn quota on guaranteed-empty fetches. Omit to scrape both.
     */
    platforms?: readonly Platform[];
  } = {}
): Promise<ScrapeResult> {
  const result: ScrapeResult = { stored: 0, updated: 0, skipped: 0, fetchErrors: 0, errors: 0 };

  const client = getClient();
  if (!client) {
    log.warn('APIFY_TOKEN not configured — skipping social media examples sync');
    return result;
  }

  const qdrant = getQdrantInstance();
  if (!(await qdrant.isAvailable())) {
    log.error('Qdrant not available — cannot index social media examples');
    result.errors = 1;
    return result;
  }

  await mistralEmbeddingService.init();
  if (!mistralEmbeddingService.isReady()) {
    log.error('Mistral embedding service not ready — cannot index social media examples');
    result.errors = 1;
    return result;
  }

  const allTargets = getScrapeTargets({
    ...(options.landesverband !== undefined && { landesverband: options.landesverband }),
    ...(options.federalOnly === true && { federalOnly: true }),
  });
  const targets =
    options.platforms !== undefined && options.platforms.length > 0
      ? allTargets.filter((t) => options.platforms!.includes(t.platform))
      : allTargets;
  const scopeLabel = [
    options.landesverband ? `landesverband=${options.landesverband}` : null,
    options.federalOnly === true ? 'federal' : null,
    options.platforms ? `platforms=${options.platforms.join(',')}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  log.info(
    `Starting social media examples sync for ${targets.length} accounts${scopeLabel ? ` (${scopeLabel})` : ''}`
  );

  if (targets.length === 0 && options.landesverband !== undefined) {
    log.warn(
      `No accounts configured for landesverband=${options.landesverband} — check LV_SOCIAL_ACCOUNTS roster`
    );
    return result;
  }

  const since =
    options.since ??
    new Date(Date.now() - DEFAULT_SINCE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const maxResults = options.maxResultsPerRun ?? MAX_RESULTS_PER_RUN;
  let fetchedTotal = 0;
  log.info(`Window: posts since ${since}, max ${maxResults} results per run`);

  for (const account of targets) {
    if (fetchedTotal >= maxResults) {
      log.warn(
        `MAX_RESULTS cap reached (${fetchedTotal}/${maxResults}) — skipping remaining accounts`
      );
      break;
    }
    const lvTag = account.landesverband ? ` [lv=${account.landesverband}]` : '';
    const label = `${account.platform}:${account.handle} (${account.country})${lvTag}`;

    let posts: RawPost[];
    try {
      log.info(`Scraping ${label}...`);
      posts = await scrapeAccount(
        client,
        account,
        Math.min(
          options.maxPostsPerAccount ?? DEFAULT_MAX_POSTS_PER_ACCOUNT,
          maxResults - fetchedTotal
        ),
        since
      );
      fetchedTotal += posts.length;
      log.info(`Fetched ${posts.length} posts from ${label}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error(`Failed to scrape ${label}: ${message}`);
      result.fetchErrors++;
      continue;
    }

    for (const post of posts) {
      try {
        const embedding = await mistralEmbeddingService.generateEmbedding(post.content);

        await qdrant.indexSocialMediaExample(post.url, embedding, post.content, account.platform, {
          country: account.country,
          source_account: post.sourceAccount,
          url: post.url,
          account_kind: account.kind,
          ...(post.publishedAt && { published_at: post.publishedAt }),
          ...(account.landesverband && { landesverband: account.landesverband }),
        });

        result.stored++;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log.error(`Failed to index post ${post.url}: ${message}`);
        result.errors++;
      }
    }
  }

  log.info(
    `Social media sync complete: ${result.stored} stored, ${result.fetchErrors} fetch errors, ${result.errors} index errors`
  );

  return result;
}
