/**
 * „Trennen" with „Rückgängig": a connection goes at once, with its project
 * shares, so chat, MCP clients and members lose access the moment the person
 * clicks. What was removed waits a few minutes in Redis, encrypted, and is put
 * back unchanged on undo. Nothing in the Nextcloud is touched.
 */
import { z } from 'zod';

import { NextcloudShareManager } from '../../utils/integrations/nextcloud/index.js';
import { createLogger } from '../../utils/logger.js';
import { redisClient } from '../../utils/redis/index.js';
import { decryptCredential, encryptCredential } from '../../utils/validation/encryption.js';
import {
  groupShareSnapshotSchema,
  restoreGroupShares,
  takeGroupShares,
} from '../groups/groupShareWriter.js';

import type { NextcloudShareLink } from '../../utils/integrations/nextcloud/types.js';

const log = createLogger('wolkeDisconnect');

/** Longer than the toast lives, short enough that a password doesn't linger. */
const UNDO_TTL_SECONDS = 10 * 60;

const undoKey = (userId: string, shareLinkId: string) => `wolke:undo:${userId}:${shareLinkId}`;

const undoSchema = z.object({
  link: z.object({
    id: z.string(),
    share_link: z.string(),
    label: z.string().nullable(),
    base_url: z.string().nullable(),
    share_token: z.string().nullable(),
    password: z.string().nullable(),
    is_active: z.boolean(),
    mcp_enabled: z.boolean(),
    write_enabled: z.boolean(),
    created_at: z.string(),
    updated_at: z.string().optional(),
  }),
  groupShares: groupShareSnapshotSchema,
});

/** `undoable: false` means: disconnected, but this one cannot be taken back. */
export async function disconnectShareLink(
  userId: string,
  shareLinkId: string
): Promise<{ undoable: boolean }> {
  const link = await NextcloudShareManager.removeShareLink(userId, shareLinkId);
  const groupShares = await takeGroupShares({
    contentType: 'nextcloud_share_link',
    contentId: shareLinkId,
    sharedByUserId: userId,
  });
  try {
    await redisClient.set(
      undoKey(userId, shareLinkId),
      encryptCredential(JSON.stringify({ link, groupShares } satisfies z.infer<typeof undoSchema>)),
      { EX: UNDO_TTL_SECONDS }
    );
    return { undoable: true };
  } catch (error) {
    log.warn(`Undo entry not written: ${(error as Error).message}`);
    return { undoable: false };
  }
}

/** `null`: too late, or never disconnected by this person. */
export async function restoreShareLink(
  userId: string,
  shareLinkId: string
): Promise<NextcloudShareLink | null> {
  const stored = await redisClient.get(undoKey(userId, shareLinkId));
  if (!stored) return null;
  const { link, groupShares } = undoSchema.parse(JSON.parse(decryptCredential(stored)));
  const restored = await NextcloudShareManager.reinsertShareLink(userId, link);
  await restoreGroupShares(userId, groupShares);
  await redisClient.del(undoKey(userId, shareLinkId));
  return restored;
}
