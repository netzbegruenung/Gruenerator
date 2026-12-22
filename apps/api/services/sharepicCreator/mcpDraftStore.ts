/**
 * Sharepic drafts made over MCP, kept for a day so the client can revise one.
 *
 * Before the widget saves a draft, its spec only lives in the tool result, and
 * a client model does not reliably send 10–50 KB of spec back as an argument.
 * So `create_sharepic` stores each draft and names it by a short ref; the
 * revision tool loads it by that ref. The key carries the user id: a ref from
 * another person's session finds nothing.
 */
import { randomBytes } from 'node:crypto';

import {
  sharepicPhotoAttributionSchema,
  sharepicSizeSchema,
  sharepicSpecSchema,
  type SharepicPhotoAttribution,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { getCachedJson, setCachedJson } from '../../utils/redis/jsonCache.js';

import { freehandVorgabenSchema } from './freehand/brief.js';
import { storeFreehandImage } from './freehand/imageStore.js';

const TTL_SECONDS = 24 * 60 * 60;
const REF_PREFIX = 'sharepic-draft:';

const storedDraftSchema = z.object({
  spec: sharepicSpecSchema,
  attributions: z.array(sharepicPhotoAttributionSchema.nullable()),
  brief: z.string(),
});
export type StoredSharepicDraft = z.infer<typeof storedDraftSchema>;

const key = (userId: string, id: string) => `mcp:sharepic-draft:${userId}:${id}`;

export async function storeMcpSharepicDraft(
  userId: string,
  draft: { spec: SharepicSpec; attributions: (SharepicPhotoAttribution | null)[]; brief: string }
): Promise<string> {
  const id = randomBytes(9).toString('base64url');
  await setCachedJson(key(userId, id), draft, TTL_SECONDS);
  return `${REF_PREFIX}${id}`;
}

const idOf = (ref: string): string | null => {
  const id = ref.trim().startsWith(REF_PREFIX) ? ref.trim().slice(REF_PREFIX.length) : '';
  return /^[\w-]{12}$/.test(id) ? id : null;
};

/** Null for an unknown, expired or foreign ref. */
export async function loadMcpSharepicDraft(
  userId: string,
  ref: string
): Promise<StoredSharepicDraft | null> {
  const id = idOf(ref);
  return id ? getCachedJson(key(userId, id), storedDraftSchema) : null;
}

/**
 * A free draft (`gestaltung: 'frei'`): its finished pictures (`imageStore.ts`)
 * plus what a revision needs. It has no spec, so it lives under a key of its own.
 */
const storedFreehandSchema = z.object({
  auftrag: z.string(),
  vorgaben: freehandVorgabenSchema,
  locale: z.enum(['de-DE', 'de-AT']),
  groesse: sharepicSizeSchema,
  slides: z.array(
    z.object({ html: z.string(), css: z.string(), photos: z.record(z.string(), z.string()) })
  ),
  /** The id of each slide's picture in the image store. */
  imageIds: z.array(z.string()),
});
export type StoredFreehandDraft = z.infer<typeof storedFreehandSchema>;

const freehandKey = (userId: string, id: string) => `mcp:sharepic-freehand:${userId}:${id}`;

/** Null when it could not be kept: the pictures exist nowhere else, so there is no draft then. */
export async function storeMcpFreehandDraft(
  userId: string,
  { images, ...draft }: Omit<StoredFreehandDraft, 'imageIds'> & { images: readonly Buffer[] }
): Promise<string | null> {
  const imageIds: string[] = [];
  for (const image of images) {
    const imageId = await storeFreehandImage(image, TTL_SECONDS);
    if (!imageId) return null;
    imageIds.push(imageId);
  }
  const id = randomBytes(9).toString('base64url');
  const stored = await setCachedJson(
    freehandKey(userId, id),
    { ...draft, imageIds } satisfies StoredFreehandDraft,
    TTL_SECONDS
  );
  return stored ? `${REF_PREFIX}${id}` : null;
}

export async function loadMcpFreehandDraft(
  userId: string,
  ref: string
): Promise<StoredFreehandDraft | null> {
  const id = idOf(ref);
  return id ? getCachedJson(freehandKey(userId, id), storedFreehandSchema) : null;
}

/** Which slides of a free draft are already in the Mediathek, by share token. */
const savedKey = (userId: string, id: string) => `mcp:sharepic-freehand-saved:${userId}:${id}`;

export async function loadSavedSlides(userId: string, ref: string): Promise<(string | null)[]> {
  const id = idOf(ref);
  return (id && (await getCachedJson(savedKey(userId, id), z.array(z.string().nullable())))) || [];
}

export async function storeSavedSlides(
  userId: string,
  ref: string,
  tokens: readonly (string | null)[]
): Promise<void> {
  const id = idOf(ref);
  if (id) await setCachedJson(savedKey(userId, id), tokens, TTL_SECONDS);
}
