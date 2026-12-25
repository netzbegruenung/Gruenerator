/**
 * Saving a sharepic the MCP widget composed and rendered in the host's
 * sandbox: a canvas of the person's own (no chat thread binds it), seeded on
 * the server like every chat mint, plus the rendered first slide as its gallery
 * thumbnail. The widget has no session; the MCP request's person owns both.
 */

import { canvasTemplateTypeSchema, type CanvasTemplateType } from '@gruenerator/contracts';

import { createSeededCanvas } from '../../routes/chat/services/sharepicEditService.js';
import { decodeDataUrl } from '../../utils/dataUrl.js';
import { createLogger } from '../../utils/logger.js';
import { updateCanvas } from '../canvas/canvasRepository.js';
import { embedAiContentCredentials } from '../media/aiContentCredentials.js';
import { getSharedMediaService } from '../sharedMediaService.js';

const log = createLogger('sharepicWidgetSave');

/** A 1080 px JPEG preview is ~200 KB; anything near this is not a thumbnail. */
export const WIDGET_THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;
const THUMBNAIL_TYPES = new Set(['image/jpeg', 'image/png']);

export class SharepicSaveRejected extends Error {}

export interface WidgetSharepicBody {
  canvasType: CanvasTemplateType;
  initialProps: Record<string, unknown>;
  format: string | null;
  title: string | null;
  /** The first slide as a data URL (JPEG or PNG). */
  thumbnail: string;
}

function decodeThumbnail(dataUrl: string): { mimeType: string; buffer: Buffer } {
  const decoded = decodeDataUrl(dataUrl, {
    expectedType: 'image',
    maxBytes: WIDGET_THUMBNAIL_MAX_BYTES,
  });
  if (!decoded || !THUMBNAIL_TYPES.has(decoded.mediaType) || decoded.buffer.length === 0)
    throw new SharepicSaveRejected('Vorschaubild fehlt, ist zu groß oder kein JPEG/PNG.');
  return { mimeType: decoded.mediaType, buffer: decoded.buffer };
}

export async function saveWidgetSharepic(
  userId: string,
  body: WidgetSharepicBody
): Promise<{ canvasId: string; studioUrl: string }> {
  // The MCP schema already narrows it; this guards the service for any other caller.
  if (!canvasTemplateTypeSchema.safeParse(body.canvasType).success)
    throw new SharepicSaveRejected(`Unbekannter Sharepic-Typ: ${body.canvasType}`);
  const thumbnail = decodeThumbnail(body.thumbnail);

  const canvasId = await createSeededCanvas({
    userId,
    canvasType: body.canvasType,
    initialProps: body.initialProps,
    format: body.format,
    title: body.title,
    summary: 'Über MCP erstellt',
  });

  // The canvas stands without its card image; the studio renders one on first open.
  try {
    const share = await getSharedMediaService().uploadMediaFile(userId, {
      fileBuffer: thumbnail.buffer,
      originalFilename: `sharepic-thumbnail-${canvasId}.${thumbnail.mimeType === 'image/png' ? 'png' : 'jpg'}`,
      mimeType: thumbnail.mimeType,
      title: null,
      altText: null,
      uploadSource: 'canvas-thumbnail',
    });
    await updateCanvas(canvasId, userId, {
      thumbnail_url: `/api/share/${share.shareToken}/download`,
    });
  } catch (err) {
    log.warn(`thumbnail for canvas ${canvasId} not saved: ${(err as Error).message}`);
  }

  return { canvasId, studioUrl: `/studio/canvas/${canvasId}` };
}

/**
 * A free sharepic is finished pictures, not a canvas: they go into the person's
 * Mediathek as they are, marked as AI-made. `saved` holds the share token of
 * every slide already there, so a retry after a failure adds only the missing
 * ones; `onSaved` gets the list after each slide.
 */
export async function saveFreehandImages(
  userId: string,
  images: readonly Buffer[],
  texts: readonly (readonly string[])[],
  saved: readonly (string | null)[],
  onSaved: (tokens: readonly (string | null)[]) => Promise<void>
): Promise<void> {
  const media = getSharedMediaService();
  const tokens = images.map((_, i) => saved[i] ?? null);
  for (const [i, image] of images.entries()) {
    const earlier = tokens[i];
    // Deleted from the Mediathek since: saving puts it back.
    if (earlier && (await media.getShareByToken(earlier))) continue;
    const said = texts[i] ?? [];
    const page = images.length > 1 ? ` (${i + 1}/${images.length})` : '';
    const share = await media.uploadMediaFile(userId, {
      fileBuffer: await embedAiContentCredentials(image),
      originalFilename: `sharepic-frei-${i + 1}.jpg`,
      mimeType: 'image/jpeg',
      title: `${(said[0] ?? 'Sharepic').slice(0, 80)}${page}`,
      altText: said.join(' · ').slice(0, 500) || null,
      uploadSource: 'ai_generated',
    });
    tokens[i] = share.shareToken;
    await onSaved(tokens);
  }
}
