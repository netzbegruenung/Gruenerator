/**
 * Zod schemas for GET /api/content — one read contract over everything the user
 * has made, in place of the three projections that drifted apart:
 * `/api/recent-activity`, `/api/share/*` and `/api/media/*`.
 *
 * Three things are different here, and each of them fixed a bug:
 *
 * 1. **A discriminated union instead of a bag of optional fields.**
 *    `recentActivityItemSchema` is one flat object with `thumbnailUrl?`,
 *    `duration?`, `boardType?`, `preview?`, `documentType?` … and nothing in the
 *    type says which field belongs to which `type`. Every consumer has to know
 *    the pairing by convention. Here `kind` is the discriminant, so a `duration`
 *    on a doc is a typecheck error rather than a silently ignored field.
 *
 * 2. **`id` is always the real row id.** `/recent-activity` puts the
 *    `share_token` in `id` for images, which is why an id taken from that feed
 *    404s against `/api/share/:id`. The token gets its own field on the one
 *    variant that has one.
 *
 * 3. **`thumbnailUrl` is built once, on the server.** Three different client
 *    constructions exist today and they disagree about `/thumbnail` vs
 *    `/preview` and about whether there is a fallback at all. On images it is
 *    required, so no client ever builds that URL again.
 */
import { z } from 'zod';

import { boardPreviewSchema } from './boards.js';
import { canvasFormatIdSchema } from './sharepicVorlagen.js';
import { storedContentOriginSchema } from './shares.js';
import { siteListItemSchema } from './sites.js';

export const contentKindSchema = z.enum(['doc', 'board', 'image', 'video', 'canvas']);
export type ContentKind = z.infer<typeof contentKindSchema>;

/** Fields every item carries, whatever it is. */
const contentItemBaseSchema = z.object({
  /** The row id. For images this is NOT the share token — see `shareToken`. */
  id: z.string(),
  title: z.string(),
  /** ISO timestamp the feed is ordered by; which column it comes from is per-kind. */
  date: z.string(),
  href: z.string(),
  deleteEndpoint: z.string(),
  creatorName: z.string().nullable(),
  accessType: z.enum(['owner', 'direct', 'group']).nullable(),
});

export const docContentItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('doc'),
  documentType: z.string(),
  emoji: z.string(),
  /** Prose excerpt for the card preview; absent on the list endpoint by design. */
  content: z.string().nullable(),
});

export const boardContentItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('board'),
  boardType: z.enum(['kanban', 'whiteboard']),
  preview: boardPreviewSchema.nullable(),
});

export const imageContentItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('image'),
  /** What `/share/:token` and the in-app viewer address the image by. */
  shareToken: z.string(),
  /** Always set: the server falls back to the on-demand preview route. */
  thumbnailUrl: z.string(),
  /** Placeholder while the variants pass is still running. */
  blurhash: z.string().nullable(),
  /** Which product made it — the Studio's Sharepic/KI split. */
  contentOrigin: storedContentOriginSchema,
});

export const videoContentItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('video'),
  /** Null until the export has rendered a poster frame. */
  thumbnailUrl: z.string().nullable(),
  /** Seconds, rounded. Null when the metadata never carried one. */
  duration: z.number().nullable(),
});

export const canvasContentItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('canvas'),
  thumbnailUrl: z.string().nullable(),
  /**
   * The canvas format id (`post-portrait`, `story-portrait`, `slide-16-9` …). A
   * stored string: a newer client may have written an id this server does not know.
   */
  format: z.string().nullable().optional(),
  pageCount: z.number().nullable().optional(),
});

export const contentItemSchema = z.discriminatedUnion('kind', [
  docContentItemSchema,
  boardContentItemSchema,
  imageContentItemSchema,
  videoContentItemSchema,
  canvasContentItemSchema,
]);

export type ContentItem = z.infer<typeof contentItemSchema>;
export type DocContentItem = z.infer<typeof docContentItemSchema>;
export type BoardContentItem = z.infer<typeof boardContentItemSchema>;
export type ImageContentItem = z.infer<typeof imageContentItemSchema>;
export type VideoContentItem = z.infer<typeof videoContentItemSchema>;
export type CanvasContentItem = z.infer<typeof canvasContentItemSchema>;

export const contentQuerySchema = z.object({
  /**
   * Comma-separated kinds, e.g. `?kind=image,video`. Filtering happens in the
   * query, before the limit — which is the whole point. `/recent-activity`
   * fetches `limit` rows per kind, merges them and cuts the merged list to
   * `limit` again, so a busy Office account starves the Studio strips.
   */
  kind: z.string().optional(),
  /** Opaque keyset token from `nextCursor`. Do not construct one by hand. */
  cursor: z.string().optional(),
  limit: z.string().optional(),
});

export const contentResponseSchema = z.object({
  items: z.array(contentItemSchema),
  /** Null when this was the last page. */
  nextCursor: z.string().nullable(),
  /**
   * Kinds whose query failed. `/recent-activity` turns any source error into an
   * empty array, which a surface cannot tell apart from "you have none" — so a
   * broken JOIN looks exactly like an empty account. Listing the failures lets
   * the UI say "konnte nicht geladen werden" instead of showing a lie.
   */
  degraded: z.array(contentKindSchema),
});

export type ContentResponse = z.infer<typeof contentResponseSchema>;

export const contentErrorSchema = z.object({
  error: z.string(),
});

// ── Office library ─────────────────────────────────────────────────────────
export const officeFilterSchema = z.enum(['all', 'doc', 'sheet', 'pres', 'board']);
export type OfficeFilter = z.infer<typeof officeFilterSchema>;

export const officeQuerySchema = z.object({
  typ: officeFilterSchema.optional(),
  search: z.string().max(500).optional(),
  sort: z.enum(['newest', 'oldest']).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
  offset: z.string().regex(/^\d+$/).optional(),
});
export type OfficeQuery = z.infer<typeof officeQuerySchema>;

/** Card projection; never downloads complete document bodies for a list. */
export const officeItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  updated_at: z.string(),
  document_subtype: z.string(),
  content: z.string(),
  creator_name: z.string(),
  access_type: z.enum(['owner', 'direct', 'group']),
  group_shares: z.array(z.object({ group_id: z.string(), group_name: z.string() })),
});
export type OfficeItem = z.infer<typeof officeItemSchema>;

export const officeResponseSchema = z.object({
  items: z.array(officeItemSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
  hasMore: z.boolean(),
});
export type OfficeResponse = z.infer<typeof officeResponseSchema>;

// ── Mediathek ──────────────────────────────────────────────────────────────

/**
 * What `?typ=` narrows the Mediathek to. `image`/`video`/`audio` are the old
 * media-type filters (canvas Sharepics count as images, Reels as videos); the
 * rest follow provenance. Old rows whose origin the backfill could not decide
 * (`unknown`) sit with the Sharepics, as everywhere else. `design` is every
 * canvas document and nothing else: sharepics, stories, slide decks, banners.
 */
export const mediathekFilterSchema = z.enum([
  'all',
  'design',
  'sharepic',
  'ki',
  'reel',
  'upload',
  'image',
  'video',
  'audio',
  // Office kinds, answered only with `office=1` (the Workplace on web).
  'doc',
  'sheet',
  'pres',
  'board',
  // Answered only with `sites=1`.
  'site',
]);
export type MediathekFilter = z.infer<typeof mediathekFilterSchema>;

/** One `shared_media` row in the shape `/api/media` has always returned. */
export const mediathekMediaItemSchema = z.object({
  kind: z.literal('media'),
  id: z.string(),
  shareToken: z.string(),
  mediaType: z.enum(['image', 'video', 'audio']),
  title: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  fileSize: z.number(),
  mimeType: z.string(),
  duration: z.number().nullable(),
  imageType: z.string().nullable(),
  imageMetadata: z.record(z.string(), z.unknown()).nullable(),
  altText: z.string().nullable(),
  uploadSource: z.string().nullable(),
  contentOrigin: storedContentOriginSchema.nullable(),
  originalFilename: z.string().nullable(),
  /** `draft` is an autosaved Sharepic: shown, but not yet published. */
  status: z.enum(['ready', 'draft']),
  downloadCount: z.number(),
  viewCount: z.number(),
  createdAt: z.string(),
});

/**
 * A Video-Editor project. Only in the Mediathek, not in `/api/content`:
 * `href` opens the editor, the tile shows the poster of the clip it opens on.
 */
export const mediathekVideoProjectItemSchema = contentItemBaseSchema.extend({
  kind: z.literal('videoProject'),
  /** Null until the project holds a Mediathek clip with a poster (or an image). */
  thumbnailUrl: z.string().nullable(),
});

/**
 * A document, sheet, office presentation or board the user may open, in the
 * Office library's card shape. Only with `office=1`.
 */
export const mediathekOfficeItemSchema = officeItemSchema.extend({
  kind: z.literal('office'),
});

/** A website the user may open, as `/api/sites` lists it. Only with `sites=1`. */
export const mediathekSiteItemSchema = siteListItemSchema.extend({
  kind: z.literal('site'),
  /** Origin of the published sites; null where none is configured. */
  public_origin: z.string().nullable(),
});

/**
 * Everything the user has in the Mediathek: their media files (minus uploaded
 * videos, which are raw material of the Video Editor), their Reels, their
 * Video-Editor projects and the editable canvas Sharepics, as one list ordered
 * by date.
 */
export const mediathekItemSchema = z.discriminatedUnion('kind', [
  mediathekMediaItemSchema,
  videoContentItemSchema,
  canvasContentItemSchema,
  mediathekVideoProjectItemSchema,
  mediathekOfficeItemSchema,
  mediathekSiteItemSchema,
]);

export type MediathekItem = z.infer<typeof mediathekItemSchema>;
export type MediathekMediaItem = z.infer<typeof mediathekMediaItemSchema>;
export type MediathekVideoProjectItem = z.infer<typeof mediathekVideoProjectItemSchema>;
export type MediathekOfficeItem = z.infer<typeof mediathekOfficeItemSchema>;
export type MediathekSiteItem = z.infer<typeof mediathekSiteItemSchema>;

export const mediathekQuerySchema = z.object({
  typ: mediathekFilterSchema.optional(),
  /** Narrows to the canvas documents of one format; every other kind drops out. */
  format: canvasFormatIdSchema.optional(),
  search: z.string().optional(),
  sort: z.enum(['newest', 'oldest']).optional(),
  limit: z.string().optional(),
  offset: z.string().optional(),
  /**
   * `1`: office documents and boards join the list (the Workplace on web). A
   * client that does not ask, like the app's shipped binaries, never gets the
   * `office` kind or matches for its filters.
   */
  office: z.enum(['1']).optional(),
  /**
   * `1`: the user's websites join the list. Opt-in like `office`: the app's
   * shipped binaries would label the unknown kind „Videoprojekt“.
   */
  sites: z.enum(['1']).optional(),
});

export const mediathekResponseSchema = z.object({
  items: z.array(mediathekItemSchema),
  /** Matches of the whole filter, search included — not just this page. */
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
  hasMore: z.boolean(),
});

export type MediathekResponse = z.infer<typeof mediathekResponseSchema>;

// ── Zuletzt (sidebar) ──────────────────────────────────────────────────────

/** The formats of the sidebar's „Zuletzt" list. */
export const recentKindSchema = z.enum(['chat', 'doc', 'sharepic', 'board', 'video', 'notebook']);
export type RecentKind = z.infer<typeof recentKindSchema>;

export const recentItemSchema = z.object({
  kind: recentKindSchema,
  id: z.string(),
  title: z.string(),
  /** When it was last used: changed, or opened where that is recorded. */
  date: z.string(),
  href: z.string(),
  /** False for a row shared with the caller: it can be opened, not renamed or deleted. */
  isOwner: z.boolean(),
  /**
   * The stored subtype, which decides how the row opens, renames and deletes:
   * the document subtype, `video` for a Video-Editor project, `reel` for a Reel.
   */
  subtype: z.string().nullable(),
});
export type RecentItem = z.infer<typeof recentItemSchema>;

export const recentsQuerySchema = z.object({
  /**
   * One format; without it everything but chats, which the client already holds
   * in its thread list. `sharepic` also lists the chats a sharepic was made in.
   */
  typ: recentKindSchema.exclude(['chat']).optional(),
  /** `nextCursor` of the previous page. */
  cursor: z.string().max(200).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
});
export type RecentsQuery = z.infer<typeof recentsQuerySchema>;

export const recentsResponseSchema = z.object({
  items: z.array(recentItemSchema),
  nextCursor: z.string().nullable(),
  /** Notebooks live in another store; true when it did not answer and they are missing. */
  notebooksMissing: z.boolean(),
});
export type RecentsResponse = z.infer<typeof recentsResponseSchema>;
