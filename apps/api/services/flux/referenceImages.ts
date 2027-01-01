/**
 * Reference-image preparation for FLUX multi-reference editing.
 *
 * The BFL API caps input + output at 9 megapixels combined. We reserve
 * ~1MP headroom for the output and split the remaining budget evenly
 * across the reference images. Images already under their share pass
 * through byte-identical; oversized ones are downscaled via sharp.
 *
 * Shared between the imageEdit contract router and the ChatGraph
 * imageEditNode.
 */

import sharp from 'sharp';

import { IMAGE_MODEL_BY_ID, type ImageModelId } from '@gruenerator/shared/models';

import type { ReferenceImage } from './FluxImageService.js';

const TOTAL_INPUT_BUDGET_MP = 8;
const MP = 1_000_000;

export const MAX_REFERENCE_IMAGES = 10;

/**
 * Zentrale referenzabhängige Modellwahl für ALLE Bildbearbeitungs-Routen
 * (Chat-ImageEditNode, /api/image-edit, Legacy-/api/flux/*-edit, Sharepic-Szene).
 *
 * Melious (`regolo-image`) ist eine reine Text-zu-Bild-Implementierung und
 * lehnt Referenzbilder ab (MeliousImageService wirft) — mit Referenzbildern
 * darf nie Melious laufen, sonst würde ein Foto stillschweigend zu einem
 * völlig neuen Bild. Als Ersatz dient BFL Flux Klein, das günstigste
 * reference-taugliche Modell (max. 4 Referenzen laut Katalog).
 */
export function resolveImageEditModel(
  preferred: ImageModelId,
  referenceCount: number
): ImageModelId {
  if (referenceCount > 0 && IMAGE_MODEL_BY_ID[preferred].backend === 'melious') {
    return 'flux-klein';
  }
  return preferred;
}

/**
 * DE-Default für Bildaufgaben im beschränkten Kontext (Plan
 * 2026-12-15-de-modellkosten.md): FLUX.2 [klein] über Melious (`regolo-image`).
 * Bewusst in diesem DB-freien Modul (nicht in `user/imageModelPreference.ts`),
 * damit reine Modellwahl-Module (z. B. sceneBackground) keinen ProfileService
 * samt Datenbank/Qdrant in Tests hochziehen (Review #6639 Runde 5).
 */
export const DE_IMAGE_DEFAULT: ImageModelId = 'regolo-image';

/**
 * DE-Default referenzabhängig aufgelöst über die zentrale Wahl
 * (`resolveImageEditModel`): ohne Referenzbild regolo-image/Melious, MIT
 * Referenzbild BFL Flux Klein (Melious lehnt Referenzbilder ab).
 */
export function deImageEditModel(referenceCount: number): ImageModelId {
  return resolveImageEditModel(DE_IMAGE_DEFAULT, referenceCount);
}

export async function fitToBudget(images: ReferenceImage[]): Promise<ReferenceImage[]> {
  if (images.length === 0) return images;
  const capPx = Math.max(1, Math.floor(TOTAL_INPUT_BUDGET_MP / images.length)) * MP;

  return Promise.all(
    images.map(async (img) => {
      const meta = await sharp(img.buffer).metadata();
      const width = meta.width ?? 0;
      const height = meta.height ?? 0;
      if (!width || !height || width * height <= capPx) return img;

      const scale = Math.sqrt(capPx / (width * height));
      const buffer = await sharp(img.buffer)
        .resize({
          width: Math.max(1, Math.floor(width * scale)),
          height: Math.max(1, Math.floor(height * scale)),
          fit: 'inside',
        })
        .jpeg({ quality: 90 })
        .toBuffer();
      return { buffer, mimeType: 'image/jpeg' };
    })
  );
}
