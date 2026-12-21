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
  sharepicSpecSchema,
  type SharepicPhotoAttribution,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { getCachedJson, setCachedJson } from '../../utils/redis/jsonCache.js';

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

/** Null for an unknown, expired or foreign ref. */
export async function loadMcpSharepicDraft(
  userId: string,
  ref: string
): Promise<StoredSharepicDraft | null> {
  const id = ref.trim().startsWith(REF_PREFIX) ? ref.trim().slice(REF_PREFIX.length) : '';
  if (!/^[\w-]{12}$/.test(id)) return null;
  return getCachedJson(key(userId, id), storedDraftSchema);
}
