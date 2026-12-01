import { type SharepicPhotoAttribution } from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { getUnsplashService } from '../unsplash/UnsplashApiService.js';

import { findStockPhotos, stockPhotoCredit } from './catalog.js';

const log = createLogger('sharepicCreator:quickEditPhoto');

export interface QuickEditPhoto {
  filename: string;
  attribution: SharepicPhotoAttribution | null;
}

/**
 * The stock photo for a typed background query — the same two sources the
 * creator draws from (our own catalog first, then a live Unsplash search), but
 * without a model: the first hit wins. Null when nothing was found. The credit
 * is resolved here, so the saved sharepic carries it like a drafted one.
 */
export async function resolveQuickEditPhoto(query: string): Promise<QuickEditPhoto | null> {
  const [photo] = await findStockPhotos([query]);
  if (!photo) return null;
  // Unsplash counts a photo as used once it lands on a sharepic (API Terms).
  const location = photo.live?.attribution.downloadLocation;
  if (location) {
    getUnsplashService()
      .trackDownload(location)
      .catch((error: unknown) => log.warn(`download tracking failed: ${String(error)}`));
  }
  const credit = await stockPhotoCredit(photo.filename);
  return {
    filename: photo.filename,
    attribution: credit
      ? {
          photographer: credit.photographer,
          profileUrl: credit.profileUrl,
          photoUrl: credit.photoUrl,
        }
      : null,
  };
}
