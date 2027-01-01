/** `<!-- foto 1: english query -->` in a slide becomes a stock photo behind `<img src="foto:1">`. */
import sharp from 'sharp';

import { createLogger } from '../../../utils/logger.js';
import { aiText } from '../../ai/generate.js';
import { MISTRAL_5_FLASH } from '../../ai/models.js';
import { getUnsplashService } from '../../unsplash/UnsplashApiService.js';
import { findStockPhotos, stockPhotoCredit } from '../catalog.js';
import { loadSource } from '../cutOut.js';

import type { AIRequestData } from '../../ai/types.js';

const log = createLogger('sharepicCreator:freehandPhotos');

export interface FreehandPhoto {
  /** Catalogue or Unsplash file name; kept so a revision shows the same photo. */
  filename: string;
  jpeg: Buffer;
}

const COMMENT = /<!--\s*foto ([1-3]):\s*([\s\S]*?)-->/g;

export const photoQueries = (html: string): [ref: string, query: string][] =>
  [...html.matchAll(COMMENT)].map((m) => [`foto:${m[1]}`, m[2]!.trim().slice(0, 80)]);

export async function loadStockPhoto(filename: string): Promise<FreehandPhoto | null> {
  const source = await loadSource(filename, '', []);
  if (!source) return null;
  const jpeg = await sharp(source)
    .rotate()
    .resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return { filename, jpeg };
}

const PICK = `Du siehst nummerierte Stockfotos. Wähle das erste, das zum Suchbegriff passt und KEINE Menschen zeigt – auch nicht klein, angeschnitten, von hinten oder nur Hände – und keinen lesbaren Markennamen. Antworte nur mit der Nummer, oder 0, wenn keines taugt.`;

/**
 * The first candidate without people. A free slide never shows any: faces
 * would be free to tint or caption. No answer means no photo.
 */
async function withoutPeople(query: string, candidates: readonly FreehandPhoto[]): Promise<number> {
  const images = await Promise.all(
    candidates.map(async (c) => ({
      type: 'image' as const,
      source: {
        data: (
          await sharp(c.jpeg).resize({ width: 400 }).jpeg({ quality: 70 }).toBuffer()
        ).toString('base64'),
        media_type: 'image/jpeg' as const,
      },
    }))
  );
  const answer = await aiText({
    lane: 'sharepic_creator_review',
    pinned: { ...MISTRAL_5_FLASH, fallback: [] } as never,
    system: PICK,
    messages: [
      {
        role: 'user',
        content: [
          ...images.flatMap((image, i) => [{ type: 'text', text: `Foto ${i + 1}:` }, image]),
          { type: 'text', text: `Suchbegriff: ${query}` },
        ],
      },
    ] as NonNullable<AIRequestData['messages']>,
    temperature: 0,
    maxOutputTokens: 4000,
    timeoutMs: 30_000,
  });
  return Number(/\d+/.exec(answer)?.[0] ?? 0) - 1;
}

export async function findPhoto(query: string): Promise<FreehandPhoto | null> {
  try {
    const found = (await findStockPhotos([query])).slice(0, 4);
    const loaded = await Promise.all(
      found.map((f) => loadStockPhoto(f.filename).catch(() => null))
    );
    const candidates = loaded.filter((p): p is FreehandPhoto => p !== null);
    if (!candidates.length) return null;
    const photo = candidates[await withoutPeople(query, candidates)];
    if (!photo) return null;
    // Unsplash counts a photo as used once it lands on a draft (API Terms).
    const location = found.find((f) => f.filename === photo.filename)?.live?.attribution
      .downloadLocation;
    if (location) {
      getUnsplashService()
        .trackDownload(location)
        .catch((error: unknown) => log.warn(`download tracking failed: ${String(error)}`));
    }
    return photo;
  } catch (error) {
    log.warn(`no photo for "${query}": ${(error as Error).message}`);
    return null;
  }
}

/** „Name (Unsplash)“ per photo used, for the result text. */
export async function photoCredits(filenames: readonly string[]): Promise<string[]> {
  const credits = await Promise.all(
    [...new Set(filenames)].map(async (name) => {
      const credit = await stockPhotoCredit(name).catch(() => null);
      return credit ? `${credit.photographer} (Unsplash)` : null;
    })
  );
  return [...new Set(credits.filter((c): c is string => c !== null))];
}

/** The photos a slide shows without a line that says what to look for. */
export function withoutQuery(html: string, source: string): string[] {
  const named = new Set([...photoQueries(source)].map(([ref]) => ref));
  const shown = new Set([...html.matchAll(/src="(foto:\d)"/g)].map((m) => m[1]!));
  return [...shown].filter((ref) => !named.has(ref));
}
