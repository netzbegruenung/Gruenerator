/**
 * Image references from writers that are not the editor (chat, MCP) → a URL a site accepts.
 *
 * A tool never passes a raw URL: only an image that publishing accepts (`isSiteImage`) works,
 * so an outside URL would fail only at publish. Accepted references:
 * - `mediathek:<share token>` (also `sharepic:<token>` from the media tool): an image of the
 *   person's own media library, checked for owner, type and trash;
 * - `stock:<Stichwort>`: the best matching stock photo for the keyword;
 * - a URL the outline already shows (kept as it is), or `''` to remove the image. An Unsplash
 *   photo counts only once its credit is recorded (picked in the editor): a tool cannot hotlink
 *   a photo nobody credits.
 */
import { isSiteImage, isUnsplashPhotoUrl } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { unsplashCredits } from '../unsplash/unsplashPhotos.js';

import { pickImage } from './generation/runSiteGeneration.js';

export type SiteImageResult = { ok: true; url: string } | { ok: false; message: string };

const LIBRARY_PREFIXES = ['mediathek:', 'sharepic:'] as const;
const STOCK_PREFIX = 'stock:';
const TOKEN_RE = /^[A-Za-z0-9_-]{1,32}$/;

export async function resolveSiteImage(userId: string, ref: string): Promise<SiteImageResult> {
  const value = ref.trim();
  if (value === '' || (isSiteImage(value) && value.startsWith('/')))
    return { ok: true, url: value };
  if (isUnsplashPhotoUrl(value)) {
    const credits = await unsplashCredits([value]);
    return credits[value]
      ? { ok: true, url: value }
      : { ok: false, message: 'Unsplash-Fotos nur über die Bildauswahl im Editor' };
  }

  const libraryPrefix = LIBRARY_PREFIXES.find((prefix) => value.startsWith(prefix));
  if (libraryPrefix) {
    const token = value.slice(libraryPrefix.length);
    if (!TOKEN_RE.test(token))
      return { ok: false, message: `Unbekannter Mediathek-Verweis „${ref}“` };
    const rows = await getPostgresInstance().query<{ share_token: string }>(
      `SELECT share_token FROM shared_media
        WHERE share_token = $1 AND user_id = $2 AND media_type = 'image' AND deleted_at IS NULL`,
      [token, userId]
    );
    if (!rows[0]) {
      return { ok: false, message: `Kein Bild „${ref}“ in deiner Mediathek gefunden` };
    }
    return { ok: true, url: `/api/share/${rows[0].share_token}/preview` };
  }

  if (value.startsWith(STOCK_PREFIX)) {
    const keyword = value.slice(STOCK_PREFIX.length).trim();
    if (!keyword) return { ok: false, message: 'stock: braucht ein Stichwort' };
    const url = await pickImage(keyword, []);
    return url ? { ok: true, url } : { ok: false, message: `Kein Stockbild zu „${keyword}“` };
  }

  return {
    ok: false,
    message:
      'Bilder nur als „mediathek:<id>“, „stock:<Stichwort>“ oder als Bildpfad aus sites_lesen',
  };
}
