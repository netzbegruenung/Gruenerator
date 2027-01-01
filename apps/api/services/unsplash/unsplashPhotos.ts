/**
 * Unsplash photos on websites: picked in the editor, hotlinked from images.unsplash.com, credited
 * at the image. The credit is recorded here when a photo is picked, read from Unsplash (never from
 * the client, so nobody can put a wrong name under someone else's photo), and looked up by the
 * photo's path when a page is rendered.
 */
import {
  canonicalUnsplashUrl,
  unsplashPhotoPath,
  type UnsplashCredit,
  type UnsplashCredits,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { addUnsplashUTM } from '../../utils/unsplashUtils.js';

import { getUnsplashService } from './UnsplashApiService.js';

import type { UnsplashPhotoRow } from '../../database/schema/unsplashPhotos.js';

const log = createLogger('unsplashPhotos');

type CreditRow = Pick<UnsplashPhotoRow, 'path' | 'photographer' | 'username'>;

function creditOf(row: Pick<CreditRow, 'photographer' | 'username'>): UnsplashCredit {
  return {
    photographer: row.photographer,
    profileUrl: addUnsplashUTM(`https://unsplash.com/@${encodeURIComponent(row.username)}`),
  };
}

/**
 * A photo picked for a website: records its credit and tracks the download (Unsplash's API
 * guidelines). Null when Unsplash hands out no URL a site can store.
 */
export async function pickUnsplashPhoto(
  photoId: string
): Promise<{ url: string; credit: UnsplashCredit } | null> {
  const service = getUnsplashService();
  const photo = await service.getPhoto(photoId);
  const url = canonicalUnsplashUrl(photo.url);
  const path = url ? unsplashPhotoPath(url) : null;
  if (!url || !path) return null;

  const { photographer, photographerSlug: username, downloadLocation } = photo.attribution;
  await getPostgresInstance().query(
    `INSERT INTO unsplash_photos (path, photo_id, photographer, username)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (path) DO UPDATE
       SET photo_id = EXCLUDED.photo_id, photographer = EXCLUDED.photographer,
           username = EXCLUDED.username, updated_at = now()`,
    [path, photo.attribution.photoId, photographer, username]
  );
  if (downloadLocation) {
    service.trackDownload(downloadLocation).catch((error: unknown) => {
      log.warn('[pickUnsplashPhoto] download tracking failed', error);
    });
  }
  return { url, credit: creditOf({ photographer, username }) };
}

/** The recorded credits of stored Unsplash URLs; a URL without a record is left out. */
export async function unsplashCredits(urls: Iterable<string>): Promise<UnsplashCredits> {
  const pathOf = new Map<string, string>();
  for (const url of urls) {
    const path = unsplashPhotoPath(url);
    if (path) pathOf.set(url, path);
  }
  if (pathOf.size === 0) return {};
  const rows = await getPostgresInstance().query<CreditRow>(
    'SELECT path, photographer, username FROM unsplash_photos WHERE path = ANY($1::text[])',
    [[...new Set(pathOf.values())]]
  );
  const byPath = new Map(rows.map((row) => [row.path, creditOf(row)]));
  const credits: Record<string, UnsplashCredit> = {};
  for (const [url, path] of pathOf) {
    const credit = byPath.get(path);
    if (credit) credits[url] = credit;
  }
  return credits;
}
