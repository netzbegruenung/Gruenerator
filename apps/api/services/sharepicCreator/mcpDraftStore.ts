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
 * A free draft (`gestaltung: 'frei'`): the finished pictures plus what a
 * revision needs. It has no spec, so it lives under a key of its own.
 */
const storedFreehandSchema = z.object({
  auftrag: z.string(),
  vorgaben: freehandVorgabenSchema,
  locale: z.enum(['de-DE', 'de-AT']),
  groesse: sharepicSizeSchema,
  slides: z.array(
    z.object({ html: z.string(), css: z.string(), photos: z.record(z.string(), z.string()) })
  ),
  /** Base64 JPEG per slide, as shown and as saved. */
  images: z.array(z.string()),
});
export type StoredFreehandDraft = z.infer<typeof storedFreehandSchema>;

const freehandKey = (userId: string, id: string) => `mcp:sharepic-freehand:${userId}:${id}`;

export async function storeMcpFreehandDraft(
  userId: string,
  draft: StoredFreehandDraft
): Promise<string> {
  const id = randomBytes(9).toString('base64url');
  await setCachedJson(freehandKey(userId, id), draft, TTL_SECONDS);
  return `${REF_PREFIX}${id}`;
}

export async function loadMcpFreehandDraft(
  userId: string,
  ref: string
): Promise<StoredFreehandDraft | null> {
  const id = idOf(ref);
  return id ? getCachedJson(freehandKey(userId, id), storedFreehandSchema) : null;
}
