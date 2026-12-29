// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Blog of a Website: articles ("Artikel") with categories and tags ("Kategorien", "Schlagwörter").
 *
 * Articles live in Postgres (`site_posts`, `site_terms`, `site_post_terms`), not in the site's
 * Y.Doc: the working copy sits in columns, the public state is frozen in `published` when the
 * article is published, as the site row keeps `published_snapshot`. Every change carries the
 * `rev` of the last read; a stale one is refused with `SITE_POST_CHANGED_CODE`, so neither an open
 * editor tab nor the chat silently overwrites the other.
 *
 * Status, term kinds and the article node set are F0 once merged (rows, published jsonb).
 */
import { z } from 'zod';

import { slugifyName } from '../slug.js';

import { RICH_TEXT_NODE_TYPES, type RichTextMark, richTextMarkSchema } from './richtext.js';
import { isSiteImage, siteImageFocusSchema, siteRoleSchema } from './sites.js';

export const SITE_POSTS_MAX = 500;
export const SITE_POST_TITLE_MAX = 140;
export const SITE_POST_SLUG_MAX = 80;
export const SITE_POST_EXCERPT_MAX = 300;
export const SITE_POST_BODY_MAX = 40_000;
/** Table cells of a published article; empty ones do not count as text. */
export const SITE_POST_TABLE_CELLS_MAX = 5_000;
/** Largest `colspan`/`rowspan` of a cell, also for reading: work must not grow with a number. */
export const SITE_POST_CELL_SPAN_MAX = 100;
export const SITE_POST_AUTHOR_MAX = 80;
export const SITE_POST_META_DESCRIPTION_MAX = 160;
export const SITE_POST_IMAGE_ALT_MAX = 200;
export const SITE_POST_IMAGE_CAPTION_MAX = 300;
export const SITE_POST_IMAGE_CREDIT_MAX = 120;
export const SITE_POST_QUOTE_CITE_MAX = 160;
export const SITE_POST_CATEGORIES_MAX = 5;
export const SITE_POST_TAGS_MAX = 15;
export const SITE_TERM_NAME_MAX = 40;
/** Articles on one page of the overview and of an archive. */
export const SITE_BLOG_PAGE_SIZE = 10;
/** Entries of the RSS feed. */
export const SITE_BLOG_FEED_SIZE = 20;

export const SITE_POST_CHANGED_CODE = 'SITE_POST_CHANGED';
export const SITE_POST_CHANGED_MESSAGE =
  'Der Artikel wurde inzwischen woanders geändert. Lade ihn neu und versuche es noch einmal.';

export const sitePostStatusSchema = z.enum(['draft', 'published']);
export type SitePostStatus = z.infer<typeof sitePostStatusSchema>;

export const siteTermKindSchema = z.enum(['category', 'tag']);
export type SiteTermKind = z.infer<typeof siteTermKindSchema>;

// ── Article text ────────────────────────────────────────────────────────────

/**
 * The site's closed rich-text set plus the article's own blocks: a quote (`cite`: who said it),
 * an info box, a divider, a picture (`alt`, `caption`, `credit`, `wide`) and a table (rows of
 * header and body cells with `colspan`/`rowspan`, each holding paragraphs). A picture takes only
 * an image a site may show (`isSiteImage`: own media library or stock), never an outside URL.
 */
export const ARTICLE_NODE_TYPES = [
  ...RICH_TEXT_NODE_TYPES,
  'blockquote',
  'image',
  'infoBox',
  'horizontalRule',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
] as const;
export type ArticleNodeType = (typeof ARTICLE_NODE_TYPES)[number];

export interface ArticleNode {
  type: ArticleNodeType;
  attrs?: Record<string, unknown> | undefined;
  marks?: RichTextMark[] | undefined;
  text?: string | undefined;
  content?: ArticleNode[] | undefined;
}

export interface ArticleDoc {
  type: 'doc';
  content?: ArticleNode[] | undefined;
}

/** An optional text attribute: absent, null or a string of at most `max` characters. */
function optionalText(value: unknown, max: number, label: string, ctx: z.RefinementCtx): void {
  if (value === undefined || value === null) return;
  if (typeof value !== 'string' || value.length > max) {
    ctx.addIssue({ code: 'custom', message: `${label} zu lang (höchstens ${max} Zeichen)` });
  }
}

/** `limits` off: the same node set without the length limits (`articleDocShapeSchema`). */
function articleNode(limits: boolean): z.ZodType<ArticleNode> {
  const max = (length: number) => (limits ? length : Infinity);
  const self: z.ZodType<ArticleNode> = z.lazy(() =>
    z
      .object({
        type: z.enum(ARTICLE_NODE_TYPES),
        attrs: z.record(z.string(), z.unknown()).optional(),
        marks: z.array(richTextMarkSchema).optional(),
        text: z.string().optional(),
        content: z.array(self).optional(),
      })
      .superRefine((node, ctx) => {
        if (node.type === 'heading') {
          const level = node.attrs?.['level'];
          if (level !== 2 && level !== 3) {
            ctx.addIssue({ code: 'custom', message: 'heading level must be 2 or 3' });
          }
        }
        if (node.type === 'image') {
          const src = node.attrs?.['src'];
          const alt = node.attrs?.['alt'] ?? '';
          if (typeof src !== 'string' || src === '' || !isSiteImage(src)) {
            ctx.addIssue({
              code: 'custom',
              message: 'Bilder nur aus der Mediathek, als Stockbild oder von Unsplash',
            });
          }
          if (typeof alt !== 'string' || alt.length > max(SITE_POST_IMAGE_ALT_MAX)) {
            ctx.addIssue({ code: 'custom', message: 'Bildbeschreibung zu lang' });
          }
          optionalText(
            node.attrs?.['caption'],
            max(SITE_POST_IMAGE_CAPTION_MAX),
            'Bildunterschrift',
            ctx
          );
          optionalText(
            node.attrs?.['credit'],
            max(SITE_POST_IMAGE_CREDIT_MAX),
            'Bildnachweis',
            ctx
          );
          const wide = node.attrs?.['wide'];
          if (wide !== undefined && typeof wide !== 'boolean') {
            ctx.addIssue({ code: 'custom', message: 'Bildbreite ungültig' });
          }
        }
        if (node.type === 'blockquote') {
          optionalText(
            node.attrs?.['cite'],
            max(SITE_POST_QUOTE_CITE_MAX),
            'Quelle des Zitats',
            ctx
          );
        }
        if (node.type === 'tableHeader' || node.type === 'tableCell') {
          for (const name of ['colspan', 'rowspan']) {
            const span = node.attrs?.[name] ?? 1;
            if (
              typeof span !== 'number' ||
              !Number.isInteger(span) ||
              span < 1 ||
              span > SITE_POST_CELL_SPAN_MAX
            ) {
              ctx.addIssue({ code: 'custom', message: 'Verbundene Zellen ungültig' });
            }
          }
        }
      })
  );
  return self;
}

export const articleNodeSchema = articleNode(true);

const tableProblem = (cells: number): string =>
  `Die Tabellen sind zu groß (${cells} von höchstens ${SITE_POST_TABLE_CELLS_MAX} Zellen)`;

function countTableCells(nodes: readonly ArticleNode[]): number {
  let cells = 0;
  for (const node of nodes) {
    if (node.type === 'tableHeader' || node.type === 'tableCell') cells += 1;
    if (node.content) cells += countTableCells(node.content);
  }
  return cells;
}

/** Plain-text length, as `getRichTextLength` counts it (a picture counts as nothing). */
export function getArticleTextLength(doc: ArticleDoc): number {
  const parts: string[] = [];
  const collect = (nodes: readonly ArticleNode[]) => {
    for (const node of nodes) {
      if (node.type === 'text') {
        if (parts.length === 0) parts.push('');
        parts[parts.length - 1] += node.text ?? '';
      } else if (node.type === 'paragraph' || node.type === 'heading') {
        parts.push('');
        if (node.content) collect(node.content);
      } else if (node.content) {
        collect(node.content);
      }
    }
  };
  collect(doc.content ?? []);
  return parts.join(' ').length;
}

export const articleDocSchema: z.ZodType<ArticleDoc> = z
  .object({
    type: z.literal('doc'),
    content: z.array(articleNodeSchema).optional(),
  })
  .superRefine((doc, ctx) => {
    const length = getArticleTextLength(doc);
    if (length > SITE_POST_BODY_MAX) {
      ctx.addIssue({
        code: 'custom',
        message: `Der Text ist zu lang (${length} von höchstens ${SITE_POST_BODY_MAX} Zeichen)`,
      });
    }
    const cells = countTableCells(doc.content ?? []);
    if (cells > SITE_POST_TABLE_CELLS_MAX) {
      ctx.addIssue({ code: 'custom', message: tableProblem(cells) });
    }
  });

/** For reading: a document that is too long to publish must still open. */
export const articleDocShapeSchema: z.ZodType<ArticleDoc> = z.object({
  type: z.literal('doc'),
  content: z.array(articleNode(false)).optional(),
});

/** What the conversion of a document tells the person: what the Website will not show as written. */
export const articleNoticeSchema = z.enum([
  'colors',
  'code',
  'lists',
  'media',
  'foreign_images',
  'missing_alt',
  'mentions',
  'link_editable',
]);
export type ArticleNotice = z.infer<typeof articleNoticeSchema>;

/** Titles a new document is born with; none of them counts as a title someone chose. */
export const DEFAULT_DOC_TITLES: readonly string[] = [
  'Neues Dokument',
  'Neuer Antrag',
  'Neue Pressemitteilung',
  'Neues Protokoll',
  'Neue Notiz',
  'Neuer Redaktionsplan',
  'Untitled Document',
];

export function emptyArticleDoc(): ArticleDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

export const isArticleDocEmpty = (doc: ArticleDoc | null | undefined): boolean =>
  !doc || (getArticleTextLength(doc) === 0 && !articleImages(doc).length);

/** Every picture of the text, in order. */
export function articleImages(doc: ArticleDoc): { src: string; alt: string }[] {
  const out: { src: string; alt: string }[] = [];
  const walk = (nodes: readonly ArticleNode[]) => {
    for (const node of nodes) {
      if (node.type === 'image' && typeof node.attrs?.['src'] === 'string') {
        const alt = node.attrs['alt'];
        out.push({ src: node.attrs['src'], alt: typeof alt === 'string' ? alt : '' });
      }
      if (node.content) walk(node.content);
    }
  };
  walk(doc.content ?? []);
  return out;
}

/**
 * A picture's credit and width have no Markdown form (`articleDocToMarkdown`). A writer that
 * reads the text as Markdown and writes it back keeps them from the stored picture with the
 * same source; a new picture starts without.
 */
export function keepPictureDetails(next: ArticleDoc, stored: ArticleDoc | null): ArticleDoc {
  const details = new Map<string, Record<string, unknown>>();
  const collect = (nodes: readonly ArticleNode[]) => {
    for (const node of nodes) {
      const src = node.attrs?.['src'];
      if (node.type === 'image' && typeof src === 'string' && !details.has(src)) {
        details.set(src, {
          credit: node.attrs?.['credit'] ?? '',
          wide: node.attrs?.['wide'] ?? false,
        });
      }
      if (node.content) collect(node.content);
    }
  };
  collect(stored?.content ?? []);
  if (!details.size) return next;
  const apply = (nodes: readonly ArticleNode[]): ArticleNode[] =>
    nodes.map((node) => {
      const src = node.attrs?.['src'];
      const kept = node.type === 'image' && typeof src === 'string' ? details.get(src) : undefined;
      if (kept) return { ...node, attrs: { ...kept, ...node.attrs } };
      return node.content ? { ...node, content: apply(node.content) } : node;
    });
  return { ...next, content: apply(next.content ?? []) };
}

// ── Addresses ───────────────────────────────────────────────────────────────

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Words an article address may not be: they are archive paths under `/blog`. */
export const RESERVED_POST_SLUGS: readonly string[] = ['kategorie', 'schlagwort', 'feed.xml'];

/** Why `slug` cannot be an article address; null when it can. Uniqueness is checked by the DB. */
export function sitePostSlugProblem(slug: string): string | null {
  if (slug === '') return 'Die Adresse fehlt';
  if (slug.length > SITE_POST_SLUG_MAX || !SLUG_PATTERN.test(slug)) {
    return 'Die Adresse darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten';
  }
  if (RESERVED_POST_SLUGS.includes(slug)) return 'Diese Adresse ist für das Blog reserviert';
  return null;
}

// ── Terms ───────────────────────────────────────────────────────────────────

export const siteTermSchema = z.object({
  id: z.string(),
  kind: siteTermKindSchema,
  slug: z.string(),
  name: z.string(),
  /** Articles of the site that carry the term, drafts included. */
  postCount: z.number().int(),
});
export type SiteTerm = z.infer<typeof siteTermSchema>;

/** A term as an article shows it. */
export const siteTermRefSchema = z.object({ slug: z.string(), name: z.string() });
export type SiteTermRef = z.infer<typeof siteTermRefSchema>;

const termName = z
  .string()
  .trim()
  .min(1, 'Der Name fehlt')
  .max(SITE_TERM_NAME_MAX, `Höchstens ${SITE_TERM_NAME_MAX} Zeichen`)
  .refine((name) => slugifyName(name, '') !== '', 'Der Name braucht Buchstaben oder Ziffern');

export const createSiteTermBodySchema = z.object({ kind: siteTermKindSchema, name: termName });
export const updateSiteTermBodySchema = z.object({ name: termName });
export const siteTermListResponseSchema = z.object({ terms: z.array(siteTermSchema) });

// ── Articles ────────────────────────────────────────────────────────────────

const postImage = z
  .string()
  .max(2000)
  .refine(
    (value) => isSiteImage(value),
    'Bilder nur aus der Mediathek, als Stockbild oder von Unsplash'
  );

/**
 * The working copy of an article, as the editor and the tools read it. Title and text come from
 * its document; `documentId` is null only for an article from before articles had one.
 */
export const sitePostSchema = z.object({
  id: z.string(),
  siteId: z.string(),
  rev: z.number().int(),
  status: sitePostStatusSchema,
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  body: articleDocShapeSchema,
  documentId: z.string().nullable(),
  coverImage: z.string(),
  coverImageFocus: siteImageFocusSchema.nullable(),
  authorName: z.string(),
  metaDescription: z.string(),
  categories: z.array(siteTermRefSchema),
  tags: z.array(siteTermRefSchema),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Published, and the working copy differs from what is online. */
  hasUnpublishedChanges: z.boolean(),
});
export type SitePost = z.infer<typeof sitePostSchema>;

export const sitePostListItemSchema = sitePostSchema.pick({
  id: true,
  rev: true,
  status: true,
  slug: true,
  title: true,
  excerpt: true,
  documentId: true,
  coverImage: true,
  categories: true,
  tags: true,
  publishedAt: true,
  updatedAt: true,
  hasUnpublishedChanges: true,
});
export type SitePostListItem = z.infer<typeof sitePostListItemSchema>;

export const sitePostListQuerySchema = z.object({
  status: sitePostStatusSchema.optional(),
  q: z.string().max(100).optional(),
  /** Slug of a category or tag. */
  term: z.string().max(SITE_POST_SLUG_MAX).optional(),
});

export const sitePostListResponseSchema = z.object({
  posts: z.array(sitePostListItemSchema),
  /** Whether the Website is online: a published article shows only then. */
  siteIsPublished: z.boolean(),
});

const termNames = (max: number) => z.array(termName).max(max);

/** Fields an article write may set; absent ones stay as they are. */
export const sitePostFieldsSchema = z.object({
  title: z.string().max(SITE_POST_TITLE_MAX),
  slug: z.string().max(SITE_POST_SLUG_MAX),
  excerpt: z.string().max(SITE_POST_EXCERPT_MAX),
  body: articleDocSchema,
  coverImage: postImage,
  coverImageFocus: siteImageFocusSchema.nullable(),
  authorName: z.string().max(SITE_POST_AUTHOR_MAX),
  metaDescription: z.string().max(SITE_POST_META_DESCRIPTION_MAX),
  /** Names; a name the site does not have yet becomes a new term. */
  categories: termNames(SITE_POST_CATEGORIES_MAX),
  tags: termNames(SITE_POST_TAGS_MAX),
});
export type SitePostFields = z.infer<typeof sitePostFieldsSchema>;

/** With `documentId` that document becomes the article; without it `title` and `body` fill a new one. */
export const createSitePostBodySchema = sitePostFieldsSchema
  .partial()
  .extend({ documentId: z.string().uuid().optional() });
export type CreateSitePostBody = z.infer<typeof createSitePostBodySchema>;

// `title` and `body` belong to the document: still read, so that the server can refuse an old
// editor instead of dropping its text silently. No limits, or that refusal would not be reached.
export const updateSitePostBodySchema = sitePostFieldsSchema.partial().extend({
  title: z.string().optional(),
  body: articleDocShapeSchema.optional(),
  rev: z.number().int(),
});
export type UpdateSitePostBody = z.infer<typeof updateSitePostBodySchema>;

export const publishSitePostBodySchema = z.object({
  /** `publish` puts the working copy online (again); `unpublish` takes the article offline. */
  action: z.enum(['publish', 'unpublish']),
  rev: z.number().int(),
});
export type PublishSitePostBody = z.infer<typeof publishSitePostBodySchema>;

export const sitePostResponseSchema = z.object({ post: sitePostSchema });

/** Where a document is used as an article; null when it is none the caller may see. */
export const sitePostOfDocumentResponseSchema = z.object({
  post: z
    .object({
      siteId: z.string(),
      postId: z.string(),
      siteTitle: z.string(),
      subdomain: z.string(),
      role: siteRoleSchema,
    })
    .nullable(),
  /**
   * Set instead of `post` for the document's owner without a role on the Website: just enough
   * to delete the article while it is a draft.
   */
  ownedArticle: z
    .object({
      siteId: z.string(),
      postId: z.string(),
      siteTitle: z.string(),
      status: sitePostStatusSchema,
    })
    .nullable(),
});
export type OwnedArticle = NonNullable<
  z.infer<typeof sitePostOfDocumentResponseSchema>['ownedArticle']
>;
export type SitePostOfDocument = NonNullable<
  z.infer<typeof sitePostOfDocumentResponseSchema>['post']
>;

export const siteBlogErrorSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  /** Field problems of a refused publish. */
  issues: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});

// ── Public state ────────────────────────────────────────────────────────────

/** What `site_posts.published` holds: the article as it went online. */
export const publishedSitePostSchema = z.object({
  title: z.string().min(1).max(SITE_POST_TITLE_MAX),
  excerpt: z.string().max(SITE_POST_EXCERPT_MAX),
  body: articleDocSchema,
  coverImage: postImage,
  coverImageFocus: siteImageFocusSchema.nullable(),
  authorName: z.string().max(SITE_POST_AUTHOR_MAX),
  metaDescription: z.string().max(SITE_POST_META_DESCRIPTION_MAX),
});
export type PublishedSitePost = z.infer<typeof publishedSitePostSchema>;

/** An article as a public page renders it: the frozen state plus address, date and terms. */
export interface PublicSitePost extends PublishedSitePost {
  slug: string;
  publishedAt: string;
  updatedAt: string;
  categories: SiteTermRef[];
  tags: SiteTermRef[];
}

/**
 * The article as it would go online, without the limits and required fields of
 * `publishedSitePostSchema`, so that an unfinished article has a preview too.
 */
export const sitePostPreviewSchema = z.object({
  post: z.object({
    title: z.string(),
    excerpt: z.string(),
    body: articleDocShapeSchema,
    coverImage: z.string(),
    coverImageFocus: siteImageFocusSchema.nullable(),
    authorName: z.string(),
    metaDescription: z.string(),
  }),
  /** What keeps it from going online. */
  problems: z.array(z.object({ field: z.string(), message: z.string() })),
  notices: z.array(articleNoticeSchema),
});
export type SitePostPreview = z.infer<typeof sitePostPreviewSchema>;

/** `articleDocSchema` in the words shown when publishing. */
function articleBodyProblems(body: ArticleDoc): string[] {
  const out = new Set<string>();
  if (getArticleTextLength(body) > SITE_POST_BODY_MAX) {
    out.add(`Der Text ist länger als ${SITE_POST_BODY_MAX.toLocaleString('de-DE')} Zeichen`);
  }
  const cells = countTableCells(body.content ?? []);
  if (cells > SITE_POST_TABLE_CELLS_MAX) out.add(tableProblem(cells));
  const nodes = z.array(articleNodeSchema).safeParse(body.content ?? []);
  if (!nodes.success) for (const issue of nodes.error.issues) out.add(issue.message);
  return [...out];
}

/**
 * Problems that keep the working copy from going online, by field. An empty address is none:
 * publishing forms it from the title.
 */
export function sitePostPublishProblems(post: {
  title: string;
  slug: string;
  body: ArticleDoc;
  openSuggestions?: boolean | undefined;
}): { field: string; message: string }[] {
  const issues: { field: string; message: string }[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  const title = post.title.trim();
  if (title === '' || DEFAULT_DOC_TITLES.includes(title)) add('title', 'Der Titel fehlt');
  else if (post.title.length > SITE_POST_TITLE_MAX) {
    add('title', `Der Titel ist länger als ${SITE_POST_TITLE_MAX} Zeichen`);
  }
  const slug = post.slug === '' ? null : sitePostSlugProblem(post.slug);
  if (slug) add('slug', slug);
  if (isArticleDocEmpty(post.body)) add('body', 'Der Text fehlt');
  for (const message of articleBodyProblems(post.body)) add('body', message);
  if (post.openSuggestions) add('body', 'Im Dokument sind noch Änderungsvorschläge offen');
  return issues;
}
