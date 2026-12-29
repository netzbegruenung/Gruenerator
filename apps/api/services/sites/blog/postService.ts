/**
 * Articles of a Website's blog: the one door for the REST router and the chat and MCP tools.
 *
 * Roles as on the Website: `viewer` reads, `editor` writes the working copy, `admin` publishes
 * and deletes. A write carries the `rev` of the last read and is refused with
 * `SITE_POST_CHANGED` when someone changed the article since. Publishing freezes the working
 * copy into `published`; public pages read only that (`publicBlog.ts`).
 */
import {
  type CreateSitePostBody,
  emptyArticleDoc,
  publishedSitePostSchema,
  type PublishSitePostBody,
  SITE_POST_CHANGED_CODE,
  SITE_POST_CHANGED_MESSAGE,
  SITE_POSTS_MAX,
  type SitePost,
  type SitePostListItem,
  type sitePostListQuerySchema,
  sitePostPublishProblems,
  sitePostSlugProblem,
  slugifyName,
  type UpdateSitePostBody,
} from '@gruenerator/contracts';

import { type SitePostRow } from '../../../database/schema/sites.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { isRowId, isUniqueViolation } from '../../trash/ownedRowTrash.js';

import { type BlogResult, notFound, ok, siteAccess } from './blogResult.js';
import { setPostTerms, termsOfPosts } from './termService.js';

import type { PoolClient } from 'pg';
import type { z } from 'zod';

/** The working copy as `published` stores it; jsonb compares it by value, not key order. */
const WORKING_JSON = `jsonb_build_object(
  'title', p.title, 'excerpt', p.excerpt, 'body', p.body, 'coverImage', p.cover_image,
  'coverImageFocus', p.cover_image_focus, 'authorName', p.author_name,
  'metaDescription', p.meta_description)`;

const POST_COLUMNS = `p.id, p.site_id, p.rev, p.status, p.slug, p.title, p.excerpt, p.body,
  p.cover_image, p.cover_image_focus, p.author_name, p.meta_description, p.published_at,
  p.created_at, p.updated_at,
  (p.status = 'published' AND p.published IS DISTINCT FROM ${WORKING_JSON}) AS has_unpublished_changes`;

type PostRow = Omit<
  SitePostRow,
  'published' | 'created_by' | 'deleted_at' | 'document_id' | 'text_hash' | 'published_text_hash'
> & {
  has_unpublished_changes: boolean;
};

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

function toPost(
  row: PostRow,
  terms: { categories: SitePost['categories']; tags: SitePost['tags'] }
): SitePost {
  return {
    id: row.id,
    siteId: row.site_id,
    rev: row.rev,
    status: row.status,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    body: row.body,
    coverImage: row.cover_image,
    coverImageFocus: row.cover_image_focus ?? null,
    authorName: row.author_name,
    metaDescription: row.meta_description,
    categories: terms.categories,
    tags: terms.tags,
    publishedAt: iso(row.published_at),
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
    hasUnpublishedChanges: row.has_unpublished_changes,
  };
}

const changed = (): BlogResult<never> => ({
  ok: false,
  reason: 'conflict',
  code: SITE_POST_CHANGED_CODE,
  message: SITE_POST_CHANGED_MESSAGE,
});

const SLUG_TAKEN = 'Diese Adresse hat schon ein anderer Artikel';

async function readPost(siteId: string, postId: string): Promise<SitePost | null> {
  if (!isRowId(postId)) return null;
  const rows = await getPostgresInstance().query<PostRow>(
    `SELECT ${POST_COLUMNS} FROM site_posts p
      WHERE p.id = $1 AND p.site_id = $2 AND p.deleted_at IS NULL`,
    [postId, siteId]
  );
  if (!rows[0]) return null;
  const terms = await termsOfPosts([postId]);
  return toPost(rows[0], terms.get(postId)!);
}

export async function getSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const post = await readPost(siteId, postId);
  return post ? ok(post) : notFound();
}

export async function listSitePosts(
  userId: string,
  siteId: string,
  query: z.infer<typeof sitePostListQuerySchema>
): Promise<BlogResult<{ posts: SitePostListItem[]; siteIsPublished: boolean }>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const db = getPostgresInstance();
  const rows = await db.query<PostRow>(
    `SELECT ${POST_COLUMNS} FROM site_posts p
      WHERE p.site_id = $1 AND p.deleted_at IS NULL
        AND ($2::text IS NULL OR p.status = $2)
        AND ($3::text IS NULL OR p.title ILIKE '%' || $3 || '%')
        AND ($4::text IS NULL OR EXISTS (
              SELECT 1 FROM site_post_terms pt JOIN site_terms t ON t.id = pt.term_id
               WHERE pt.post_id = p.id AND t.slug = $4))
      ORDER BY COALESCE(p.published_at, p.updated_at) DESC, p.id
      LIMIT ${SITE_POSTS_MAX}`,
    [siteId, query.status ?? null, query.q?.trim() || null, query.term ?? null]
  );
  const site = await db.queryOne<{ is_published: boolean | null }>(
    'SELECT is_published FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [siteId]
  );
  const terms = await termsOfPosts(rows.map((row) => row.id));
  const posts = rows.map((row) => {
    const post = toPost(row, terms.get(row.id)!);
    return {
      id: post.id,
      rev: post.rev,
      status: post.status,
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      coverImage: post.coverImage,
      categories: post.categories,
      tags: post.tags,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
      hasUnpublishedChanges: post.hasUnpublishedChanges,
    };
  });
  return ok({ posts, siteIsPublished: site?.is_published === true });
}

/** `base`, or `base-2`, `base-3` … whichever no live article of the site uses. */
async function freeSlug(
  client: PoolClient,
  siteId: string,
  base: string,
  ownId: string | null = null
): Promise<string> {
  const { rows } = await client.query<{ slug: string }>(
    `SELECT slug FROM site_posts
      WHERE site_id = $1 AND deleted_at IS NULL AND (slug = $2 OR slug LIKE $2 || '-%')
        AND ($3::uuid IS NULL OR id <> $3)`,
    [siteId, base, ownId]
  );
  const taken = new Set(rows.map((row) => row.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

const SLUG_FROM_TITLE_MAX = 60;

/** An address from the title, shortened at a word, never one the blog reserves. */
export function slugFromTitle(title: string): string {
  const full = slugifyName(title, 'artikel', Number.MAX_SAFE_INTEGER);
  let slug = full.slice(0, SLUG_FROM_TITLE_MAX);
  if (full.length > SLUG_FROM_TITLE_MAX && full[SLUG_FROM_TITLE_MAX] !== '-') {
    const lastWord = slug.lastIndexOf('-');
    if (lastWord > 0) slug = slug.slice(0, lastWord);
  }
  slug = slug.replace(/-$/, '');
  return sitePostSlugProblem(slug) === null ? slug : `artikel-${slug}`;
}

/**
 * Until an article is first published and while nobody chose its address, the address follows
 * the title, as in WordPress: `artikel-2` becomes `der-neue-radweg` once the title is written.
 */
async function slugFollowingTitle(
  client: PoolClient,
  siteId: string,
  row: Pick<SitePostRow, 'id' | 'slug' | 'title' | 'published_at'>,
  title: string | undefined
): Promise<string> {
  if (row.published_at !== null || title === undefined || title.trim() === '') return row.slug;
  const derived = slugFromTitle(row.title);
  const followed = row.slug === derived || new RegExp(`^${derived}-\\d+$`).test(row.slug);
  if (!followed) return row.slug;
  const next = slugFromTitle(title);
  if (next === derived) return row.slug;
  return freeSlug(client, siteId, next, row.id);
}

type Fields = CreateSitePostBody;

async function writeTerms(client: PoolClient, siteId: string, postId: string, fields: Fields) {
  if (fields.categories) {
    await setPostTerms(client, siteId, postId, 'category', fields.categories);
  }
  if (fields.tags) await setPostTerms(client, siteId, postId, 'tag', fields.tags);
}

function invalidSlug(slug: string): BlogResult<never> | null {
  const problem = sitePostSlugProblem(slug);
  return problem
    ? {
        ok: false,
        reason: 'invalid',
        message: problem,
        issues: [{ field: 'slug', message: problem }],
      }
    : null;
}

export async function createSitePost(
  userId: string,
  siteId: string,
  fields: Fields
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  if (fields.slug !== undefined) {
    const refused = invalidSlug(fields.slug);
    if (refused) return refused;
  }
  try {
    const postId = await getPostgresInstance().transaction(async (client) => {
      const { rows: count } = await client.query<{ n: string }>(
        'SELECT count(*) AS n FROM site_posts WHERE site_id = $1 AND deleted_at IS NULL',
        [siteId]
      );
      if (Number(count[0]?.n ?? 0) >= SITE_POSTS_MAX) return null;
      const title = fields.title ?? '';
      const slug = fields.slug ?? (await freeSlug(client, siteId, slugFromTitle(title)));
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO site_posts (site_id, slug, title, excerpt, body, cover_image,
           cover_image_focus, author_name, meta_description, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          siteId,
          slug,
          title,
          fields.excerpt ?? '',
          JSON.stringify(fields.body ?? emptyArticleDoc()),
          fields.coverImage ?? '',
          fields.coverImageFocus ? JSON.stringify(fields.coverImageFocus) : null,
          fields.authorName ?? '',
          fields.metaDescription ?? '',
          userId,
        ]
      );
      const id = rows[0]!.id;
      await writeTerms(client, siteId, id, fields);
      return id;
    });
    if (postId === null) {
      return {
        ok: false,
        reason: 'invalid',
        message: `Eine Website hat höchstens ${SITE_POSTS_MAX} Artikel`,
      };
    }
    return ok((await readPost(siteId, postId))!);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'conflict', message: SLUG_TAKEN };
    throw error;
  }
}

/** The live row, locked for this transaction; null when it is gone. */
async function lockPost(client: PoolClient, siteId: string, postId: string) {
  const { rows } = await client.query<SitePostRow>(
    `SELECT * FROM site_posts
      WHERE id = $1 AND site_id = $2 AND deleted_at IS NULL FOR UPDATE`,
    [postId, siteId]
  );
  return rows[0] ?? null;
}

export async function updateSitePost(
  userId: string,
  siteId: string,
  postId: string,
  update: UpdateSitePostBody
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  if (!isRowId(postId)) return notFound();
  if (update.slug !== undefined) {
    const refused = invalidSlug(update.slug);
    if (refused) return refused;
  }
  try {
    const outcome = await getPostgresInstance().transaction(async (client) => {
      const row = await lockPost(client, siteId, postId);
      if (!row) return 'not_found' as const;
      if (row.rev !== update.rev) return 'changed' as const;
      const slug = update.slug ?? (await slugFollowingTitle(client, siteId, row, update.title));
      const focus =
        update.coverImageFocus === undefined ? row.cover_image_focus : update.coverImageFocus;
      await client.query(
        `UPDATE site_posts SET slug = $2, title = $3, excerpt = $4, body = $5, cover_image = $6,
           cover_image_focus = $7, author_name = $8, meta_description = $9,
           rev = rev + 1, updated_at = now()
         WHERE id = $1`,
        [
          postId,
          slug,
          update.title ?? row.title,
          update.excerpt ?? row.excerpt,
          JSON.stringify(update.body ?? row.body),
          update.coverImage ?? row.cover_image,
          focus ? JSON.stringify(focus) : null,
          update.authorName ?? row.author_name,
          update.metaDescription ?? row.meta_description,
        ]
      );
      await writeTerms(client, siteId, postId, update);
      return 'ok' as const;
    });
    if (outcome === 'not_found') return notFound();
    if (outcome === 'changed') return changed();
    return ok((await readPost(siteId, postId))!);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'conflict', message: SLUG_TAKEN };
    throw error;
  }
}

/**
 * `publish` freezes the working copy into `published`; the first publish sets the date, a later
 * one keeps it. `unpublish` takes the article offline and keeps the date for a later return.
 */
export async function publishSitePost(
  userId: string,
  siteId: string,
  postId: string,
  { action, rev }: PublishSitePostBody
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'admin');
  if (!access.ok) return access;
  if (!isRowId(postId)) return notFound();
  const outcome = await getPostgresInstance().transaction(async (client) => {
    const row = await lockPost(client, siteId, postId);
    if (!row) return { kind: 'not_found' as const };
    if (row.rev !== rev) return { kind: 'changed' as const };
    if (action === 'unpublish') {
      await client.query(
        `UPDATE site_posts SET status = 'draft', published = NULL, rev = rev + 1 WHERE id = $1`,
        [postId]
      );
      return { kind: 'ok' as const };
    }
    const issues = sitePostPublishProblems(row);
    const frozen = publishedSitePostSchema.safeParse({
      title: row.title,
      excerpt: row.excerpt,
      body: row.body,
      coverImage: row.cover_image,
      coverImageFocus: row.cover_image_focus ?? null,
      authorName: row.author_name,
      metaDescription: row.meta_description,
    });
    if (issues.length === 0 && !frozen.success) {
      issues.push(
        ...frozen.error.issues.map((issue) => ({
          field: String(issue.path[0] ?? ''),
          message: issue.message,
        }))
      );
    }
    if (issues.length > 0 || !frozen.success) return { kind: 'invalid' as const, issues };
    await client.query(
      `UPDATE site_posts SET status = 'published', published = $2,
         published_at = COALESCE(published_at, now()), rev = rev + 1
       WHERE id = $1`,
      [postId, JSON.stringify(frozen.data)]
    );
    return { kind: 'ok' as const };
  });
  if (outcome.kind === 'not_found') return notFound();
  if (outcome.kind === 'changed') return changed();
  if (outcome.kind === 'invalid') {
    return {
      ok: false,
      reason: 'invalid',
      message: `Der Artikel kann so nicht online gehen: ${outcome.issues.map((i) => i.message).join(', ')}`,
      issues: outcome.issues,
    };
  }
  return ok((await readPost(siteId, postId))!);
}

/** Moves an article to the Papierkorb (`postTrash.ts` restores it as a draft). */
export async function trashSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<null>> {
  const access = await siteAccess(siteId, userId, 'admin');
  if (!access.ok) return access;
  if (!isRowId(postId)) return notFound();
  const rows = await getPostgresInstance().query<{ id: string }>(
    `UPDATE site_posts SET deleted_at = now()
      WHERE id = $1 AND site_id = $2 AND deleted_at IS NULL RETURNING id`,
    [postId, siteId]
  );
  return rows[0] ? ok(null) : notFound();
}
