/**
 * Zod schemas for Unsplash image API proxy endpoints.
 *
 * Covers:
 * - apps/api/routes/unsplash/unsplashRoutes.ts
 *
 * The search response shape matches the external Unsplash API response.
 * z.unknown() is used for the 200 body — external: Unsplash REST API
 * photo search response.
 *
 * IMPORTANT: Request bodies use `.nullish()` for optional fields per the
 * 2026-04-12 production incident rule.
 */
import { z } from 'zod';

// ── GET /search ──────────────────────────────────────────────────────────────

export const unsplashSearchQuerySchema = z.object({
  query: z.string().min(1),
  page: z.string().nullish(),
  per_page: z.string().nullish(),
});

// external: Unsplash REST API photo search response
export const unsplashSearchResponseSchema = z.unknown();

// ── POST /track-download ─────────────────────────────────────────────────────

export const trackDownloadBodySchema = z.object({
  downloadLocation: z.string().min(1),
});

export const trackDownloadResponseSchema = z.object({
  success: z.boolean(),
  warning: z.string().optional(),
});

// ── Error schemas ────────────────────────────────────────────────────────────

export const unsplashErrorSchema = z.object({
  error: z.string(),
  message: z.string(),
});

export const unsplashRateLimitErrorSchema = z.object({
  error: z.string(),
  message: z.string(),
  retryAfter: z.number(),
});

// ── Unsplash photos on Sites ─────────────────────────────────────────────────
//
// Unsplash forbids storing copies, so a site hotlinks the photo from images.unsplash.com and
// credits its photographer directly at the image. A site keeps the URL in one form only: the
// photo path plus its `ixid` (the tracking id Unsplash asks to keep); the renderer adds width and
// format. The credit is not stored with the site: the server records it when the photo is picked
// (`POST /api/unsplash/photos/:photoId/use`) and looks it up by path when a page is rendered.

const UNSPLASH_IMAGE_ORIGIN = 'https://images.unsplash.com';
const UNSPLASH_PHOTO_URL =
  /^https:\/\/images\.unsplash\.com\/(photo-[A-Za-z0-9-]{6,100})\?ixid=[A-Za-z0-9_-]{1,200}$/;

/** Unsplash's own page, linked in every credit (with the referral parameters it asks for). */
export const UNSPLASH_REFERRAL_URL =
  'https://unsplash.com/?utm_source=gruenerator&utm_medium=referral';

export const isUnsplashPhotoUrl = (value: string): boolean => UNSPLASH_PHOTO_URL.test(value);

/** `photo-…` of a stored Unsplash URL: the key its credit is recorded under. */
export function unsplashPhotoPath(url: string): string | null {
  return UNSPLASH_PHOTO_URL.exec(url)?.[1] ?? null;
}

/** The stored form of a URL Unsplash's API hands out (`urls.regular`, `urls.raw`, …). */
export function canonicalUnsplashUrl(apiUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(apiUrl);
  } catch {
    return null;
  }
  const ixid = url.searchParams.get('ixid');
  if (url.origin !== UNSPLASH_IMAGE_ORIGIN || !ixid) return null;
  const canonical = `${UNSPLASH_IMAGE_ORIGIN}${url.pathname}?ixid=${ixid}`;
  return isUnsplashPhotoUrl(canonical) ? canonical : null;
}

/** Every stored Unsplash URL anywhere in a value (a snapshot, an article, a draft). */
export function collectUnsplashUrls(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (typeof value === 'string') {
    if (isUnsplashPhotoUrl(value)) into.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectUnsplashUrls(item, into);
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectUnsplashUrls(item, into);
  }
  return into;
}

export const unsplashCreditSchema = z.object({
  photographer: z.string(),
  /** The photographer's Unsplash profile, with the referral parameters. */
  profileUrl: z.string(),
});
export type UnsplashCredit = z.infer<typeof unsplashCreditSchema>;

/** Credits by stored URL. */
export type UnsplashCredits = Readonly<Record<string, UnsplashCredit>>;

export const unsplashUsePhotoParamsSchema = z.object({
  photoId: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
});

export const unsplashUsePhotoResponseSchema = z.object({
  url: z.string(),
  credit: unsplashCreditSchema,
});

export const unsplashCreditsBodySchema = z.object({
  urls: z.array(z.string().max(400)).max(200),
});

export const unsplashCreditsResponseSchema = z.object({
  credits: z.record(z.string(), unsplashCreditSchema),
});
