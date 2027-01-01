/**
 * The pictures of a document for its PDF, from the media library only and read
 * from disk. Nothing is fetched: a document may name any address, and the server
 * must not call it.
 */

import sharp from 'sharp';

import { createLogger } from '../../utils/logger.js';
import { getSharedMediaService } from '../sharedMediaService.js';
import { isRemovedStudioAssetShare } from '../studioAssets/studioAssetShare.js';

import { MEDIA_IMAGE_URL } from './contentToBlocks.js';

const log = createLogger('pdfMediaImages');

const MAX_IMAGES = 40;
/** About 230 dpi over the width of the text. */
const MAX_PIXELS = 1600;
/** CSS pixels to PDF points. */
const PT_PER_PX = 0.75;

export interface PdfMediaImage {
  bytes: Buffer;
  type: 'png' | 'jpg';
  /** Natural width in points; a small picture is not blown up. */
  width: number;
}

/**
 * Every media library picture `content` names, by share token. Whoever has the
 * address may see the picture, as with `/api/share/<token>/preview`: in the
 * trash or removed by moderation, it is left out.
 */
export async function loadPdfMediaImages(content: string): Promise<Map<string, PdfMediaImage>> {
  const tokens = new Set(
    [...content.matchAll(new RegExp(MEDIA_IMAGE_URL, 'g'))].map((match) => match[1] as string)
  );
  const images = new Map<string, PdfMediaImage>();
  if (tokens.size > MAX_IMAGES) {
    log.warn(`[pdfMediaImages] ${tokens.size} images, only the first ${MAX_IMAGES} are printed`);
  }
  // One after the other: decoded pictures are large.
  for (const token of [...tokens].slice(0, MAX_IMAGES)) {
    try {
      const image = await loadImage(token);
      if (image) images.set(token, image);
    } catch (err) {
      log.warn(`[pdfMediaImages] image not loaded: ${(err as Error).message}`);
    }
  }
  return images;
}

async function loadImage(token: string): Promise<PdfMediaImage | null> {
  const service = getSharedMediaService();
  const share = await service.getShareByToken(token);
  if (!share || share.media_type !== 'image') return null;
  if (share.status === 'processing' || share.status === 'failed') return null;
  if (await isRemovedStudioAssetShare(share)) return null;
  const file = service.getMediaFilePath(share.file_path);
  if (!file) return null;

  const source = sharp(file);
  const { hasAlpha, autoOrient } = await source.metadata();
  const resized = source
    .autoOrient()
    .resize({ width: MAX_PIXELS, height: MAX_PIXELS, fit: 'inside', withoutEnlargement: true });
  return {
    bytes: await (hasAlpha ? resized.png() : resized.jpeg({ quality: 85 })).toBuffer(),
    type: hasAlpha ? 'png' : 'jpg',
    width: autoOrient.width * PT_PER_PX,
  };
}
