/**
 * What a public page reads of a Website's blog: only published articles, only their frozen state
 * (`published`), re-checked on every read like the site snapshot. The caller has already loaded
 * the published Website for the handle, so its visibility rules are not repeated here.
 */
import {
  type PublicSitePost,
  publishedSitePostSchema,
  type SiteTermKind,
  type SiteTermRef,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createLogger } from '../../../utils/logger.js';

import { termsOfPosts } from './termService.js';

const log = createLogger('publicBlog');

interface PublicRow {
  id: string;
  slug: string;
  published: unknown;
  published_at: Date;
  updated_at: Date;
}

const PUBLIC_FROM = `FROM site_posts p
  JOIN user_sites s ON s.id = p.site_id AND s.subdomain = $1 AND s.deleted_at IS NULL
 WHERE p.deleted_at IS NULL AND p.status = 'published' AND p.published IS NOT NULL`;

/** Articles that parse, with their terms; one that does not is left out and logged. */
async function toPublic(rows: readonly PublicRow[]): Promise<PublicSitePost[]> {
  const terms = await termsOfPosts(rows.map((row) => row.id));
  return rows.flatMap((row) => {
    const parsed = publishedSitePostSchema.safeParse(row.published);
    if (!parsed.success) {
      log.warn(`published article ${row.id} does not parse`);
      return [];
    }
    return [
      {
        ...parsed.data,
        slug: row.slug,
        publishedAt: row.published_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
        ...terms.get(row.id)!,
      },
    ];
  });
}

export interface PublicPostPage {
  posts: PublicSitePost[];
  total: number;
}

/** Newest first; with `term`, only the articles carrying it. */
export async function publicPosts(
  handle: string,
  options: { limit: number; offset?: number; term?: { kind: SiteTermKind; slug: string } }
): Promise<PublicPostPage> {
  const db = getPostgresInstance();
  const params = [handle, options.term?.kind ?? null, options.term?.slug ?? null];
  const termFilter = `AND ($2::text IS NULL OR EXISTS (
      SELECT 1 FROM site_post_terms pt JOIN site_terms t ON t.id = pt.term_id
       WHERE pt.post_id = p.id AND t.kind = $2 AND t.slug = $3))`;
  const rows = await db.query<PublicRow>(
    `SELECT p.id, p.slug, p.published, p.published_at, p.updated_at ${PUBLIC_FROM} ${termFilter}
      ORDER BY p.published_at DESC, p.id DESC
      LIMIT $4 OFFSET $5`,
    [...params, options.limit, options.offset ?? 0]
  );
  const count = await db.queryOne<{ n: string }>(
    `SELECT count(*) AS n ${PUBLIC_FROM} ${termFilter}`,
    params
  );
  return { posts: await toPublic(rows), total: Number(count?.n ?? 0) };
}

/** One article with its older and newer neighbour, for the links under it. */
export async function publicArticle(
  handle: string,
  slug: string
): Promise<{
  post: PublicSitePost;
  older: PublicSitePost | null;
  newer: PublicSitePost | null;
} | null> {
  const db = getPostgresInstance();
  const [row] = await db.query<PublicRow>(
    `SELECT p.id, p.slug, p.published, p.published_at, p.updated_at ${PUBLIC_FROM}
        AND p.slug = $2`,
    [handle, slug]
  );
  const [post] = row ? await toPublic([row]) : [];
  if (!row || !post) return null;
  const neighbour = async (older: boolean) => {
    const rows = await db.query<PublicRow>(
      `SELECT p.id, p.slug, p.published, p.published_at, p.updated_at ${PUBLIC_FROM}
          AND (p.published_at, p.id) ${older ? '<' : '>'}
              (SELECT published_at, id FROM site_posts WHERE id = $2 AND deleted_at IS NULL)
        ORDER BY p.published_at ${older ? 'DESC' : 'ASC'}, p.id ${older ? 'DESC' : 'ASC'}
        LIMIT 1`,
      // Compared in SQL: a JS Date keeps milliseconds, published_at has microseconds.
      [handle, row.id]
    );
    return (await toPublic(rows))[0] ?? null;
  };
  return { post, older: await neighbour(true), newer: await neighbour(false) };
}

/** A term with at least one published article; null otherwise (its archive is a 404). */
export async function publicTerm(
  handle: string,
  kind: SiteTermKind,
  slug: string
): Promise<SiteTermRef | null> {
  return getPostgresInstance().queryOne<SiteTermRef>(
    `SELECT t.slug, t.name FROM site_terms t
       JOIN user_sites s ON s.id = t.site_id AND s.subdomain = $1 AND s.deleted_at IS NULL
      WHERE t.kind = $2 AND t.slug = $3
        AND EXISTS (SELECT 1 FROM site_post_terms pt
                      JOIN site_posts p ON p.id = pt.post_id
                     WHERE pt.term_id = t.id AND p.deleted_at IS NULL AND p.status = 'published'
                       AND p.published IS NOT NULL)`,
    [handle, kind, slug]
  );
}

/** Whether the blog shows at all: at least one published article. */
export async function hasPublicPosts(handle: string): Promise<boolean> {
  const row = await getPostgresInstance().queryOne<{ found: boolean }>(
    `SELECT EXISTS (SELECT 1 ${PUBLIC_FROM}) AS found`,
    [handle]
  );
  return row?.found === true;
}

/** Everything the sitemap lists: articles with their last change, and the used terms. */
export async function publicBlogIndex(handle: string): Promise<{
  posts: { slug: string; updatedAt: string }[];
  terms: { kind: SiteTermKind; slug: string }[];
}> {
  const db = getPostgresInstance();
  const posts = await db.query<{ slug: string; updated_at: Date }>(
    `SELECT p.slug, p.updated_at ${PUBLIC_FROM} ORDER BY p.published_at DESC`,
    [handle]
  );
  const terms = await db.query<{ kind: SiteTermKind; slug: string }>(
    `SELECT DISTINCT t.kind, t.slug FROM site_terms t
       JOIN site_post_terms pt ON pt.term_id = t.id
       JOIN site_posts p ON p.id = pt.post_id
       JOIN user_sites s ON s.id = t.site_id AND s.subdomain = $1 AND s.deleted_at IS NULL
      WHERE p.deleted_at IS NULL AND p.status = 'published' AND p.published IS NOT NULL
      ORDER BY t.kind, t.slug`,
    [handle]
  );
  return {
    posts: posts.map((row) => ({ slug: row.slug, updatedAt: row.updated_at.toISOString() })),
    terms,
  };
}

/** Whether a published article shows an Unsplash photo: the privacy policy then says so. */
export async function publicPostsUseUnsplash(handle: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ uses: boolean }>(
    `SELECT EXISTS (SELECT 1 ${PUBLIC_FROM}
        AND p.published::text LIKE '%https://images.unsplash.com/%') AS uses`,
    [handle]
  );
  return rows[0]?.uses === true;
}

/** The readers the public page router gets injected (`createSitePagesRouter`). */
export const publicBlog = {
  publicPosts,
  publicArticle,
  publicTerm,
  hasPublicPosts,
  publicBlogIndex,
  publicPostsUseUnsplash,
};
export type PublicBlog = typeof publicBlog;
