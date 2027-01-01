/**
 * WordPress REST API Extractor
 *
 * Discovers article URLs by querying a WordPress site's `/wp-json/wp/v2/posts`
 * endpoint with a category filter. Lets the scraper bypass HTML-listing pagination
 * entirely on WP sites where article URLs don't share the listing-path prefix
 * (root-permalink sites where /category/X/ is a virtual index, not part of the
 * article URL — see mv-lv, thueringen-lv, sachsen-anhalt-lv post-relaunch).
 *
 * Returns canonical article URLs only; the existing per-URL Qdrant skip and
 * ContentExtractor pipeline still runs to fetch+parse each post page. This keeps
 * the integration small but means N+1 HTTP fetches per content path. A future
 * optimization can pipe `post.content.rendered` directly into DocumentProcessor.
 */

import { HttpStatusError } from '../../../base/BaseScraper.js';

import type {
  LandesverbandSource,
  ContentPath,
} from '../../../../../config/landesverbaendeConfig.js';

interface WpPost {
  link: string;
}

/** Builds the WP REST API posts URL, incl. optional categories_exclude (WP AND NOT). */
export function buildWpApiUrl(
  baseUrl: string,
  categories: string,
  page: number,
  perPage: number,
  excludeCategoryIds: number[] | undefined,
  recentQuery: string
): string {
  const excludeQuery = excludeCategoryIds?.length
    ? `&categories_exclude=${excludeCategoryIds.join(',')}`
    : '';
  return `${baseUrl}/wp-json/wp/v2/posts?categories=${categories}&per_page=${perPage}&page=${page}&_fields=link${excludeQuery}${recentQuery}`;
}

/**
 * One message per configured category the site no longer knows. WordPress answers
 * a posts query for a deleted category with 200 and an empty list, so a relaunch
 * that renumbers categories otherwise reads as "nothing new" (#6826). Only for
 * full runs. Anything but a clean 404 says nothing about the category.
 */
export async function findUnknownWpCategories(
  baseUrl: string,
  wpApi: NonNullable<ContentPath['wpApi']>,
  fetchUrl: (url: string) => Promise<Response>
): Promise<string[]> {
  const listed = wpApi.categoryIds?.length ? wpApi.categoryIds : [wpApi.categoryId];
  const ids = new Set([...listed, ...(wpApi.excludeCategoryIds ?? [])]);
  const messages: string[] = [];
  for (const id of ids) {
    if (id === undefined) continue;
    const url = `${baseUrl}/wp-json/wp/v2/categories/${id}?_fields=id`;
    try {
      await fetchUrl(url);
    } catch (error) {
      if (error instanceof HttpStatusError && error.status === 404) {
        messages.push(`WordPress category ${id} does not exist (${url}: HTTP 404)`);
      }
    }
  }
  return messages;
}

export class WpApiExtractor {
  constructor(
    private fetchUrl: (url: string) => Promise<Response>,
    private delay: (ms: number) => Promise<void>
  ) {}

  async extractArticleLinks(
    source: LandesverbandSource,
    contentPath: ContentPath,
    log: (msg: string) => void,
    modifiedAfter?: Date | null
  ): Promise<string[]> {
    if (!contentPath.wpApi) return [];

    const {
      categoryId,
      categoryIds,
      excludeCategoryIds,
      maxPages = 50,
      boundByAge = false,
    } = contentPath.wpApi;
    // Union several categories in one query (comma-separated = WP OR). Falls back
    // to the single categoryId. Dedup by URL still happens downstream in Qdrant.
    const categories = (
      categoryIds?.length ? categoryIds : categoryId != null ? [categoryId] : []
    ).join(',');
    if (!categories) {
      log(`[WP API] no categoryId/categoryIds configured for ${contentPath.type}, skipping`);
      return [];
    }
    const perPage = 100;
    // Incremental window: restrict to posts changed since `modifiedAfter`, newest
    // first, so an hourly run pulls the handful of recent edits instead of the
    // whole category. Catches edits to existing posts, not just new ones.
    let recentQuery = '';
    if (modifiedAfter) {
      recentQuery = `&modified_after=${modifiedAfter.toISOString()}&orderby=modified&order=desc`;
      log(`[WP API] incremental: posts modified after ${modifiedAfter.toISOString()}`);
    } else if (boundByAge && source.maxAgeYears != null) {
      // Full run: bound discovery to the age window server-side so we don't fetch
      // (and 404 on) years of ancient archive posts the store-stage filter drops.
      const after = new Date();
      after.setFullYear(after.getFullYear() - source.maxAgeYears);
      recentQuery = `&after=${after.toISOString()}`;
      log(
        `[WP API] bounded: posts published after ${after.toISOString()} (${source.maxAgeYears}y)`
      );
    }
    const links = new Set<string>();
    let page = 1;

    while (page <= maxPages) {
      const url = buildWpApiUrl(
        source.baseUrl,
        categories,
        page,
        perPage,
        excludeCategoryIds,
        recentQuery
      );
      let response: Response;
      try {
        response = await this.fetchUrl(url);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        log(`[WP API] page ${page} fetch failed: ${msg}`);
        break;
      }

      // WP returns HTTP 400 with code rest_post_invalid_page_number when paging
      // past the last page. Treat that as a normal end-of-results.
      if (response.status === 400) {
        log(`[WP API] page ${page} beyond range, stopping`);
        break;
      }
      if (!response.ok) {
        log(`[WP API] page ${page} HTTP ${response.status}, stopping`);
        break;
      }

      let posts: WpPost[];
      try {
        posts = (await response.json()) as WpPost[];
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        log(`[WP API] page ${page} JSON parse failed: ${msg}`);
        break;
      }
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const post of posts) {
        if (post.link) links.add(post.link);
      }
      log(`[WP API] page ${page}: ${posts.length} posts (total: ${links.size})`);

      if (posts.length < perPage) break;
      page++;
      await this.delay(300);
    }

    return Array.from(links);
  }
}
