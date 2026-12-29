/**
 * Articles of a Website's blog: the one door for the REST router and the chat and MCP tools.
 *
 * Title and text of an article live in its document (`postDocument.ts`), the other fields here.
 * The `title` and `body` columns are read only for articles from before that.
 *
 * Roles as on the Website: `viewer` reads, `editor` writes the working copy, `admin` publishes
 * and deletes. A write carries the `rev` of the last read and is refused with
 * `SITE_POST_CHANGED` when someone changed the article since. Publishing freezes the working
 * copy into `published`; public pages read only that (`publicBlog.ts`). Preview and publish
 * build that state with the same `prepareArticle`.
 */
import {
  type ArticleDoc,
  type ArticleNotice,
  articleNoticeSchema,
  type CreateSitePostBody,
  DEFAULT_DOC_TITLES,
  emptyArticleDoc,
  publishedSitePostSchema,
  type PublishSitePostBody,
  SITE_POST_CHANGED_CODE,
  SITE_POST_CHANGED_MESSAGE,
  SITE_POSTS_MAX,
  type SitePost,
  type SitePostListItem,
  type sitePostListQuerySchema,
  type SitePostPreview,
  sitePostPublishProblems,
  sitePostSlugProblem,
  slugifyName,
  type UpdateSitePostBody,
} from '@gruenerator/contracts';

import { type SitePostRow } from '../../../database/schema/sites.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { closeCollabRooms, HocuspocusInternalError } from '../../collab/hocuspocusInternal.js';
import { type CollabDocRow, isDocumentOwner } from '../../docs/CollaborativeDocumentService.js';
import { type LiveDocument, readLiveDocument } from '../../docs/docContentService.js';
import { isRowId, isUniqueViolation } from '../../trash/ownedRowTrash.js';

import { articleToDocHtml, docHtmlToArticle } from './articleHtml.js';
import { type BlogFailure, type BlogResult, notFound, ok, siteAccess } from './blogResult.js';
import { connectDocument, insertSeededDocument } from './postDocument.js';
import { setPostTerms, termsOfPosts } from './termService.js';

import type { PoolClient } from 'pg';
import type { z } from 'zod';

/** The article's own fields as `published` stores them; jsonb compares by value, not key order. */
const FIELDS_JSON = `jsonb_build_object(
  'excerpt', p.excerpt, 'coverImage', p.cover_image, 'coverImageFocus', p.cover_image_focus,
  'authorName', p.author_name, 'metaDescription', p.meta_description)`;

const TITLE = `CASE WHEN p.document_id IS NULL THEN p.title ELSE COALESCE(cd.title, '') END`;

// Without its document an article compares the stored columns; with one, the text's hash, so
// that no list has to decode a document.
const HAS_UNPUBLISHED_CHANGES = `(p.status = 'published' AND CASE
    WHEN p.document_id IS NULL THEN p.published IS DISTINCT FROM
      ${FIELDS_JSON} || jsonb_build_object('title', p.title, 'body', p.body)
    ELSE p.text_hash IS DISTINCT FROM p.published_text_hash
      OR cd.title IS DISTINCT FROM p.published->>'title'
      OR p.published - 'title' - 'body' IS DISTINCT FROM ${FIELDS_JSON}
  END)`;

/** Whoever has the link may write into the document, so also into the next published text. */
const LINK_EDITABLE = `((cd.is_public OR cd.share_mode <> 'private')
  AND COALESCE(cd.share_permission, 'editor') <> 'viewer')`;

const POST_COLUMNS = `p.id, p.site_id, p.rev, p.status, p.slug, ${TITLE} AS title, p.excerpt,
  p.body, p.cover_image, p.cover_image_focus, p.author_name, p.meta_description,
  p.published_at, p.created_at, p.updated_at, p.document_id, cd.id AS live_document_id,
  p.text_hash, ${LINK_EDITABLE} AS link_editable,
  ${HAS_UNPUBLISHED_CHANGES} AS has_unpublished_changes`;

const POST_FROM = `FROM site_posts p
  LEFT JOIN collaborative_documents cd ON cd.id = p.document_id AND cd.deleted_at IS NULL`;

type PostRow = Omit<
  SitePostRow,
  'published' | 'created_by' | 'deleted_at' | 'published_text_hash'
> & {
  /** Null when the document is in the Papierkorb. */
  live_document_id: string | null;
  /** Null without a readable document. */
  link_editable: boolean | null;
  has_unpublished_changes: boolean;
};

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

type Terms = { categories: SitePost['categories']; tags: SitePost['tags'] };

function toListItem(row: PostRow, terms: Terms): SitePostListItem {
  return {
    id: row.id,
    rev: row.rev,
    status: row.status,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    documentId: row.document_id,
    coverImage: row.cover_image,
    categories: terms.categories,
    tags: terms.tags,
    publishedAt: iso(row.published_at),
    updatedAt: iso(row.updated_at)!,
    hasUnpublishedChanges: row.has_unpublished_changes,
  };
}

function toPost(row: PostRow, terms: Terms, body: ArticleDoc): SitePost {
  return {
    ...toListItem(row, terms),
    siteId: row.site_id,
    body,
    coverImageFocus: row.cover_image_focus ?? null,
    authorName: row.author_name,
    metaDescription: row.meta_description,
    createdAt: iso(row.created_at)!,
  };
}

const changed = (): BlogResult<never> => ({
  ok: false,
  reason: 'conflict',
  code: SITE_POST_CHANGED_CODE,
  message: SITE_POST_CHANGED_MESSAGE,
});

const SLUG_TAKEN = 'Diese Adresse hat schon ein anderer Artikel';

const UNAVAILABLE: BlogFailure = {
  ok: false,
  reason: 'unavailable',
  message: 'Der Text ist gerade nicht erreichbar. Versuch es gleich noch einmal.',
};

// No door leads here (a document with a live article cannot be deleted), but waiting would not
// help, so it must not read like an outage.
const DOCUMENT_TRASHED: BlogFailure = {
  ok: false,
  reason: 'conflict',
  message: 'Das Dokument zu diesem Artikel liegt im Papierkorb. Stelle es zuerst wieder her.',
};

/** The document as the collab service shows it; null when it cannot be read. */
async function readDocument(documentId: string): Promise<LiveDocument | null> {
  try {
    return await readLiveDocument(documentId);
  } catch (error) {
    if (error instanceof HocuspocusInternalError) return null;
    throw error;
  }
}

async function findRow(siteId: string, postId: string): Promise<PostRow | null> {
  if (!isRowId(postId)) return null;
  const rows = await getPostgresInstance().query<PostRow>(
    `SELECT ${POST_COLUMNS} ${POST_FROM}
      WHERE p.id = $1 AND p.site_id = $2 AND p.deleted_at IS NULL`,
    [postId, siteId]
  );
  return rows[0] ?? null;
}

/**
 * The text of an article: its document's HTML and hash, or nothing for an article without one.
 */
async function readText(
  row: PostRow
): Promise<{ ok: true; live: LiveDocument | null } | BlogFailure> {
  if (row.document_id === null) return { ok: true, live: null };
  if (row.live_document_id === null) return DOCUMENT_TRASHED;
  const live = await readDocument(row.document_id);
  return live ? { ok: true, live } : UNAVAILABLE;
}

const NO_DOCUMENT: BlogFailure = {
  ok: false,
  reason: 'invalid',
  message: 'Dieser Artikel hat noch kein Dokument.',
};

/**
 * The article as publishing it now would put it online, with what keeps it offline and what
 * its document loses on the way. `slug` is the address it has, empty before the first publish.
 */
function prepareArticle(
  { title, slug, link_editable }: PostRow,
  fields: Pick<
    SitePostRow,
    'excerpt' | 'cover_image' | 'cover_image_focus' | 'author_name' | 'meta_description'
  >,
  { html, signals }: LiveDocument
): SitePostPreview {
  const { body, notices } = docHtmlToArticle(html, title);
  const found = new Set<ArticleNotice>(notices);
  for (const name of ['colors', 'lists', 'media', 'mentions'] as const) {
    if (signals[name]) found.add(name);
  }
  if (link_editable) found.add('link_editable');
  return {
    post: {
      title,
      excerpt: fields.excerpt,
      body,
      coverImage: fields.cover_image,
      coverImageFocus: fields.cover_image_focus ?? null,
      authorName: fields.author_name,
      metaDescription: fields.meta_description,
    },
    problems: sitePostPublishProblems({
      title,
      slug,
      body,
      openSuggestions: signals.openSuggestions,
    }),
    notices: articleNoticeSchema.options.filter((notice) => found.has(notice)),
  };
}

/** The article as it stands now, with a text that was already read. */
async function composePost(
  siteId: string,
  postId: string,
  html: string | null
): Promise<BlogResult<SitePost>> {
  const row = await findRow(siteId, postId);
  if (!row) return notFound();
  const terms = await termsOfPosts([postId]);
  const body = html === null ? row.body : docHtmlToArticle(html, row.title).body;
  return ok(toPost(row, terms.get(postId)!, body));
}

export async function getSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const row = await findRow(siteId, postId);
  if (!row) return notFound();
  const text = await readText(row);
  if (!text.ok) return text;
  return composePost(siteId, postId, text.live?.html ?? null);
}

/** What publishing now would put online; reads only. */
export async function previewSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<SitePostPreview>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const row = await findRow(siteId, postId);
  if (!row) return notFound();
  if (row.document_id === null) return NO_DOCUMENT;
  const text = await readText(row);
  if (!text.ok) return text;
  return ok(prepareArticle(row, row, text.live!));
}

/** Id and title of an article, for callers that need no text and so no collab service. */
export async function findSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<{ id: string; title: string }>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const row = await findRow(siteId, postId);
  return row ? ok({ id: row.id, title: row.title }) : notFound();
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
    `SELECT ${POST_COLUMNS} ${POST_FROM}
      WHERE p.site_id = $1 AND p.deleted_at IS NULL
        AND ($2::text IS NULL OR p.status = $2)
        AND ($3::text IS NULL OR ${TITLE} ILIKE '%' || $3 || '%')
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
  const posts = rows.map((row) => toListItem(row, terms.get(row.id)!));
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

type Fields = Omit<CreateSitePostBody, 'documentId'>;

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

const TEXT_LIVES_IN_DOCUMENT: BlogFailure = {
  ok: false,
  reason: 'invalid',
  message: 'Den Text bearbeitest du jetzt im Dokument. Bitte aktualisiere die App.',
};

const NOT_CONNECTED: Record<
  Exclude<Awaited<ReturnType<typeof connectDocument>>, 'ok'>,
  BlogFailure
> = {
  not_owner: {
    ok: false,
    reason: 'forbidden',
    message: 'Nur wem das Dokument gehört, kann daraus einen Artikel machen. Dupliziere es vorher.',
  },
  not_found: notFound('Dokument nicht gefunden'),
  taken: { ok: false, reason: 'conflict', message: 'Dieses Dokument ist schon ein Artikel' },
};

/** Rolls the transaction of `createSitePost` back with the answer for the caller. */
class Refused extends Error {
  constructor(readonly failure: BlogFailure) {
    super(failure.message);
  }
}

export async function createSitePost(
  userId: string,
  siteId: string,
  { documentId, ...fields }: CreateSitePostBody
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  if (documentId && (fields.title !== undefined || fields.body !== undefined)) {
    return TEXT_LIVES_IN_DOCUMENT;
  }
  if (fields.slug) {
    const refused = invalidSlug(fields.slug);
    if (refused) return refused;
  }
  // Outside the transaction: a slow collab service must not hold the document's row lock.
  const live = documentId ? await readDocument(documentId) : null;
  try {
    const created = await getPostgresInstance().transaction(async (client) => {
      const { rows: count } = await client.query<{ n: string }>(
        'SELECT count(*) AS n FROM site_posts WHERE site_id = $1 AND deleted_at IS NULL',
        [siteId]
      );
      if (Number(count[0]?.n ?? 0) >= SITE_POSTS_MAX) {
        throw new Refused({
          ok: false,
          reason: 'invalid',
          message: `Eine Website hat höchstens ${SITE_POSTS_MAX} Artikel`,
        });
      }

      let document: { id: string; html: string; hash: string };
      if (documentId) {
        const connected = await connectDocument(client, { userId, siteId, documentId });
        if (connected !== 'ok') throw new Refused(NOT_CONNECTED[connected]);
        if (!live) throw new Refused(UNAVAILABLE);
        document = { id: documentId, html: live.html, hash: live.hash };
      } else {
        document = await insertSeededDocument(client, {
          userId,
          title: fields.title?.trim() || DEFAULT_DOC_TITLES[0]!,
          html: articleToDocHtml(fields.body ?? emptyArticleDoc()),
        });
      }

      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO site_posts (site_id, slug, body, excerpt, cover_image, cover_image_focus,
           author_name, meta_description, created_by, document_id, text_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          siteId,
          fields.slug ?? '',
          JSON.stringify(emptyArticleDoc()),
          fields.excerpt ?? '',
          fields.coverImage ?? '',
          fields.coverImageFocus ? JSON.stringify(fields.coverImageFocus) : null,
          fields.authorName ?? '',
          fields.metaDescription ?? '',
          userId,
          document.id,
          document.hash,
        ]
      );
      const id = rows[0]!.id;
      await writeTerms(client, siteId, id, fields);
      return { id, html: document.html };
    });
    return composePost(siteId, created.id, created.html);
  } catch (error) {
    if (error instanceof Refused) return error.failure;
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

/** Changes the article's own fields; title and text are refused, they belong to the document. */
export async function updateSitePost(
  userId: string,
  siteId: string,
  postId: string,
  update: UpdateSitePostBody
): Promise<BlogResult<SitePost>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  if (update.title !== undefined || update.body !== undefined) return TEXT_LIVES_IN_DOCUMENT;
  if (update.slug !== undefined) {
    const refused = invalidSlug(update.slug);
    if (refused) return refused;
  }
  const current = await findRow(siteId, postId);
  if (!current) return notFound();
  // Before the write: an answer that fails afterwards would leave the client with a stale rev.
  const text = await readText(current);
  if (!text.ok) return text;
  try {
    const outcome = await getPostgresInstance().transaction(async (client) => {
      const row = await lockPost(client, siteId, postId);
      if (!row) return 'not_found' as const;
      if (row.rev !== update.rev) return 'changed' as const;
      const focus =
        update.coverImageFocus === undefined ? row.cover_image_focus : update.coverImageFocus;
      await client.query(
        `UPDATE site_posts SET slug = $2, excerpt = $3, cover_image = $4,
           cover_image_focus = $5, author_name = $6, meta_description = $7,
           rev = rev + 1, updated_at = now()
         WHERE id = $1`,
        [
          postId,
          update.slug ?? row.slug,
          update.excerpt ?? row.excerpt,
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
    return composePost(siteId, postId, text.live?.html ?? null);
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
  const current = await findRow(siteId, postId);
  if (!current) return notFound();
  if (action === 'publish' && current.document_id === null) return NO_DOCUMENT;
  const text = await readText(current);
  // Going offline must work even when the document cannot be read.
  if (!text.ok && action === 'publish') return text;
  const write = getPostgresInstance().transaction(async (client) => {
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
    // Unreachable: an unreadable text returned above, and only a document gets this far.
    if (!text.ok || !text.live) throw new Error('publishing without a text');
    const live = text.live;
    const { post, problems } = prepareArticle(current, row, live);
    // The address comes from the title the first time an article goes online, then it stays.
    const slug = row.slug || (await freeSlug(client, siteId, slugFromTitle(post.title), postId));
    const frozen = publishedSitePostSchema.safeParse(post);
    if (problems.length > 0 || !frozen.success) {
      return {
        kind: 'invalid' as const,
        issues: problems.length
          ? problems
          : [{ field: 'post', message: 'Die Angaben zum Artikel sind ungültig' }],
      };
    }
    // `text_hash` may have been written since the read before the live text, by the store hook
    // of the collab service. That value is newer and stays.
    await client.query(
      `UPDATE site_posts SET status = 'published', published = $2, slug = $3,
         text_hash = CASE WHEN text_hash IS NOT DISTINCT FROM $5 THEN $4 ELSE text_hash END,
         published_text_hash = $4,
         published_at = COALESCE(published_at, now()), rev = rev + 1
       WHERE id = $1`,
      [postId, JSON.stringify(frozen.data), slug, live.hash, current.text_hash]
    );
    return { kind: 'ok' as const };
  });
  // Two first publishes of the same title can pick the same address.
  const outcome = await write.catch((error: unknown) => {
    if (isUniqueViolation(error)) {
      return { kind: 'invalid' as const, issues: [{ field: 'slug', message: SLUG_TAKEN }] };
    }
    throw error;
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
  return composePost(siteId, postId, text.ok ? (text.live?.html ?? null) : null);
}

/** Whether the article is backed by a live document that `userId` owns. */
async function ownsArticleDocument(
  userId: string,
  siteId: string,
  postId: string
): Promise<boolean> {
  if (!isRowId(siteId) || !isRowId(postId)) return false;
  const rows = await getPostgresInstance().query<Pick<CollabDocRow, 'created_by' | 'permissions'>>(
    `SELECT cd.created_by, cd.permissions FROM site_posts p
       JOIN user_sites us ON us.id = p.site_id AND us.deleted_at IS NULL
       JOIN collaborative_documents cd ON cd.id = p.document_id AND cd.deleted_at IS NULL
      WHERE p.id = $1 AND p.site_id = $2 AND p.deleted_at IS NULL`,
    [postId, siteId]
  );
  return rows[0] ? isDocumentOwner(rows[0], userId) : false;
}

/**
 * Moves an article to the Papierkorb (`postTrash.ts` restores it as a draft); its document stays.
 * Admins of the Website may, and the document's owner while the article is a draft: without that
 * they could not delete their own document.
 */
export async function trashSitePost(
  userId: string,
  siteId: string,
  postId: string
): Promise<BlogResult<null>> {
  const access = await siteAccess(siteId, userId, 'admin');
  if (!access.ok && !(await ownsArticleDocument(userId, siteId, postId))) return access;
  if (!isRowId(postId)) return notFound();
  // The status is part of the write, so a publish that runs meanwhile wins.
  const rows = await getPostgresInstance().query<{ document_id: string | null }>(
    `UPDATE site_posts SET deleted_at = now()
      WHERE id = $1 AND site_id = $2 AND deleted_at IS NULL
        AND ($3::boolean OR status = 'draft')
      RETURNING document_id`,
    [postId, siteId, access.ok]
  );
  if (!rows[0]) {
    return access.ok
      ? notFound()
      : {
          ok: false,
          reason: 'forbidden',
          message: 'Solange der Artikel online ist, können ihn nur Admins der Website löschen',
        };
  }
  // The team loses the document with the article; reconnecting asks for the rights again.
  if (rows[0].document_id) void closeCollabRooms([rows[0].document_id]);
  return ok(null);
}
