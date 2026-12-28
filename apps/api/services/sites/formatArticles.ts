/**
 * The newest articles a link page shows: its own, or those of the site named in
 * `format.postsFrom`. Whatever keeps them from showing gives null, and the page its fixed links.
 */
import { type SiteFormat } from '@gruenerator/contracts';
import { sitePaths, type SiteFormatArticles } from '@gruenerator/sites-design/server';
import { and, eq, isNotNull } from 'drizzle-orm';

import { userSites } from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { notTrashed } from '../../database/trash.js';
import { createLogger } from '../../utils/logger.js';

import { publicPosts } from './blog/publicBlog.js';
import { customHostnameForHandle } from './customDomainHosts.js';
import { owningProjectNotTrashed, parsePublishedSnapshot } from './publishedSite.js';

const log = createLogger('formatArticles');

const SHOWN = 3;

/** The address of a site that is public right now, under the rules of `publishedSiteQuery`. */
async function publicHandleOf(siteId: string): Promise<string | null> {
  const [row] = await getDrizzleInstance()
    .select({
      subdomain: userSites.subdomain,
      published_snapshot: userSites.published_snapshot,
    })
    .from(userSites)
    .where(
      and(
        eq(userSites.id, siteId),
        eq(userSites.is_published, true),
        eq(userSites.moderation, 'ok'),
        isNotNull(userSites.published_snapshot),
        notTrashed(userSites),
        owningProjectNotTrashed
      )
    )
    .limit(1);
  // A snapshot that does not parse is a 404, so its article links would be dead.
  return row && parsePublishedSnapshot(row) ? row.subdomain : null;
}

export async function loadFormatArticles(
  /** `origin` is the Sites host; `atRoot` says the page is served on its own domain. */
  site: { handle: string; atRoot: boolean; origin: string },
  format: SiteFormat | undefined
): Promise<SiteFormatArticles | null> {
  if (format?.kind !== 'links' || format.design === 'kacheln' || format.live === false) {
    return null;
  }
  try {
    let handle = site.handle;
    let base = '';
    let atRoot = site.atRoot;
    if (format.postsFrom) {
      const source = await publicHandleOf(format.postsFrom);
      if (!source) return null;
      const domain = customHostnameForHandle(source);
      handle = source;
      base = domain ? `https://${domain}` : site.origin;
      atRoot = domain !== null;
    }
    const { posts } = await publicPosts(handle, { limit: SHOWN });
    if (posts.length === 0) return null;
    const { blogPaths } = sitePaths(handle, atRoot);
    return {
      posts,
      indexHref: `${base}${blogPaths.index}`,
      postHref: (slug) => `${base}${blogPaths.post(slug)}`,
    };
  } catch (error) {
    log.warn(`articles of ${format.postsFrom ?? site.handle} unreadable, showing links:`, error);
    return null;
  }
}
