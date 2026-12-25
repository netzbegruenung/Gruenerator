/**
 * Building thumbnail URLs — the mint side of `thumbnailSignature`.
 *
 * Everything here runs inside list mappers, so it must stay allocation-cheap and
 * must never touch the filesystem: a recent-activity response mints ~50 of
 * these, and a `stat()` per row would turn a 2 ms mapper into a 50 ms one.
 *
 * URLs are origin-relative. An absolute URL would bake a host into data that
 * ends up in client caches and in the canvas `thumbnail_url` column, and would
 * point a dev build at production. Resolving against the API origin is the
 * client's job.
 */

import { createHash } from 'crypto';

import {
  shareTokenFromDownloadUrl,
  shareTokenFromShareUrl,
} from '@gruenerator/shared/media-library/shareUrl';

import {
  signThumbnail,
  type ThumbnailDescriptor,
  type ThumbnailKind,
} from './thumbnailSignature.js';

/**
 * The widths the endpoint will render. A closed set rather than a range: `w` is
 * unsigned, so an open range would let one valid handle drive a thousand
 * distinct sharp renders and a thousand cache files.
 *
 * 200/400/800 match the variants pre-generated at upload
 * (`sharedMediaService.VARIANT_WIDTHS`) so those requests never render anything;
 * 1200 exists for full-bleed mobile views and is always rendered on demand;
 * 2160 is the canvas editor's working tier — the scene is 1080x1350 and the
 * download UI offers up to 2x export, so 1080 x 2 is export-quality at the
 * max scale — and is rendered on demand like 1200.
 */
export const THUMBNAIL_WIDTHS = [200, 400, 800, 1200, 2160] as const;
export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number];

export const THUMBNAIL_FORMATS = ['webp', 'avif'] as const;
export type ThumbnailFormat = (typeof THUMBNAIL_FORMATS)[number];

/** The tile size every list surface uses. */
export const DEFAULT_THUMBNAIL_WIDTH = 400 satisfies ThumbnailWidth;

export function isThumbnailWidth(value: number): value is ThumbnailWidth {
  return (THUMBNAIL_WIDTHS as readonly number[]).includes(value);
}

export function isThumbnailFormat(value: string): value is ThumbnailFormat {
  return (THUMBNAIL_FORMATS as readonly string[]).includes(value);
}

/**
 * The signed path without `w`/`fmt`, for consumers that compose their own
 * srcset. Safe precisely because width and format are not signed — see
 * thumbnailSignature.ts.
 */
export function buildThumbnailBase(d: ThumbnailDescriptor): string | null {
  const sig = signThumbnail(d);
  if (!sig) return null;
  return `/api/thumbs/${d.kind}/${encodeURIComponent(d.id)}/${encodeURIComponent(d.v)}?sig=${sig}`;
}

/**
 * A ready-to-render thumbnail URL, or null when signing is not configured — in
 * which case the caller omits the field and the surface falls back to its
 * placeholder. Never return an unsigned URL: it would 403 and look like a bug.
 */
export function buildThumbnailUrl(
  d: ThumbnailDescriptor,
  opts: { w?: ThumbnailWidth; fmt?: ThumbnailFormat } = {}
): string | null {
  const base = buildThumbnailBase(d);
  if (!base) return null;
  const parts: string[] = [];
  if (opts.w) parts.push(`w=${opts.w}`);
  if (opts.fmt) parts.push(`fmt=${opts.fmt}`);
  return parts.length > 0 ? `${base}&${parts.join('&')}` : base;
}

/** The 400px WebP tile, the shape every list surface wants. */
export function buildThumbnailTileUrl(kind: ThumbnailKind, id: string, v: string): string | null {
  return buildThumbnailUrl({ kind, id, v }, { w: DEFAULT_THUMBNAIL_WIDTH, fmt: 'webp' });
}

/**
 * A tile for a row that stores an image as a URL (`resolveStoredImage` serves
 * it): a media-library upload or a remote `http(s)` image. Null for anything
 * the resolver cannot serve, so a list never ships a tile that 404s — the
 * caller keeps the raw URL as its fallback.
 */
export function buildStoredImageTileUrl(
  kind: ThumbnailKind,
  id: string,
  storedUrl: string | null | undefined
): string | null {
  if (!storedUrl) return null;
  if (!shareTokenFromShareUrl(storedUrl)) {
    if (!/^https?:\/\//i.test(storedUrl) || isServerBlockedHost(storedUrl)) return null;
  }
  return buildThumbnailTileUrl(kind, id, versionFromUrl(storedUrl));
}

/**
 * Remote hosts that answer a server-side fetch with a bot challenge, so
 * `remoteImageSource` can never cache their images. Canva's `/design/…/screen`
 * previews sit behind Cloudflare (`403`, `cf-mitigated: challenge`, measured
 * 22.10.2026) — a browser passes, our server does not. Every client prefers the
 * tile and falls back to the raw URL only when it is null, so a tile minted here
 * blanks the preview for everyone, shipped binaries included.
 */
const SERVER_BLOCKED_HOSTS = ['canva.com'];

function isServerBlockedHost(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return SERVER_BLOCKED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

/** `<template id>-<index>`: one page of a Vorlage, by its position in `images`. */
export function templatePageThumbnailId(templateId: string, index: number): string {
  return `${templateId}-${index}`;
}

const TEMPLATE_PAGE_ID_RE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(\d{1,3})$/i;

export function parseTemplatePageThumbnailId(
  id: string
): { templateId: string; index: number } | null {
  const match = TEMPLATE_PAGE_ID_RE.exec(id);
  return match ? { templateId: match[1] as string, index: Number(match[2]) } : null;
}

/**
 * A reel tile URL, or null when the project has no poster yet. The old
 * `/api/subtitler/projects/:id/thumbnail` route sits behind requireAuth, so a
 * header-less native <Image> got a 401 and the tile stayed blank.
 */
export function buildReelThumbnailUrl(project: {
  id: string;
  thumbnail_path?: string | null;
  last_edited_at?: Date | string | null;
  updated_at?: Date | string | null;
}): string | null {
  if (!project.thumbnail_path) return null;
  return buildThumbnailTileUrl(
    'reel',
    project.id,
    versionFromDate(project.last_edited_at || project.updated_at)
  );
}

/**
 * A content version from a timestamp already present in the row.
 *
 * The version is a cache-buster, never a selector: the route resolves `kind`+`id`
 * to whatever the source is *now* and uses `v` only as signed material and as a
 * cache-path segment. If it selected content it would be a second identifier
 * with its own IDOR surface.
 *
 * Second resolution, base36 — enough to change whenever the row is touched,
 * short enough to keep URLs readable.
 */
export function versionFromDate(value: Date | string | null | undefined): string {
  if (!value) return '0';
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) return '0';
  return Math.floor(ms / 1000).toString(36);
}

/**
 * A content version from a stored image URL: the row points at different pixels
 * exactly when the URL changes (a new upload is a new token, a re-crawl a new
 * `og:image`).
 */
export function versionFromUrl(url: string): string {
  return createHash('sha256').update(url).digest('base64url').slice(0, 10);
}

/**
 * A content version from a share token.
 *
 * Used for canvases, where it is exact rather than approximate: re-rendering a
 * canvas mints a NEW thumbnail share and deletes the superseded one
 * (`canvasRepository.deleteReplacedThumbnailShare`), so the token changes
 * precisely when the pixels do — and a stale URL 404s instead of quietly
 * serving the old picture.
 */
export function versionFromShareToken(token: string): string {
  return token.slice(0, 8);
}

/**
 * The content version of a media share.
 *
 * `created_at` alone is NOT enough, and this is the whole reason this helper
 * exists: `updateImageShare` (the gallery edit flow) overwrites `media.<ext>`
 * under the SAME share token. The row's creation time does not move, so a
 * version derived from it would leave every client that already fetched the
 * tile showing the pre-edit picture for a year — the exact staleness the
 * version segment is supposed to make impossible.
 *
 * The edit writes `image_metadata.updatedAt`, so that is the authority when
 * present. (The server already drops its own `thumbs/` cache on edit; it is
 * only the clients that need a changed URL.)
 */
export function versionFromShareRow(row: {
  created_at?: Date | string | null;
  image_metadata?: unknown;
}): string {
  const metadata = row.image_metadata as { updatedAt?: unknown } | null | undefined;
  const updatedAt = typeof metadata?.updatedAt === 'string' ? metadata.updatedAt : null;
  return versionFromDate(updatedAt ?? row.created_at ?? null);
}

/**
 * A canvas tile URL, or null when the canvas has no thumbnail yet (nothing has
 * rendered it) or its stored URL is not one we can resolve.
 */
export function buildCanvasThumbnailUrl(
  canvasId: string,
  storedThumbnailUrl: string | null,
  opts: { w?: ThumbnailWidth; fmt?: ThumbnailFormat } = {
    w: DEFAULT_THUMBNAIL_WIDTH,
    fmt: 'webp',
  }
): string | null {
  if (!storedThumbnailUrl) return null;
  const token = shareTokenFromDownloadUrl(storedThumbnailUrl);
  if (!token) return null;
  return buildThumbnailUrl({ kind: 'canvas', id: canvasId, v: versionFromShareToken(token) }, opts);
}

/**
 * The canvas thumbnail a response may carry — the one way from the
 * `canvas_documents.thumbnail_url` column to the wire.
 *
 * The column stores `/api/share/<token>/download`, which needs a session: web
 * sends its cookie, the app (Bearer) and every public surface get a 401 and an
 * empty tile. Hence the signed `/api/thumbs/canvas/…` URL. The stored path is
 * the fallback only when no signing key is configured, and only in its own
 * shape: the column takes whatever string a client PATCHes, so anything else
 * is dropped rather than handed to another person's `<img>`.
 *
 * `canvasThumbnailReaders.vitest.ts` keeps every reader of the column on this
 * function.
 */
export function canvasThumbnailForClient(
  canvasId: string,
  storedThumbnailUrl: string | null,
  opts: { w?: ThumbnailWidth; fmt?: ThumbnailFormat } = {
    w: DEFAULT_THUMBNAIL_WIDTH,
    fmt: 'webp',
  }
): string | null {
  if (!storedThumbnailUrl || !shareTokenFromDownloadUrl(storedThumbnailUrl)) return null;
  return buildCanvasThumbnailUrl(canvasId, storedThumbnailUrl, opts) ?? storedThumbnailUrl;
}
