import { deleteCachedKey } from '../../utils/redis/jsonCache.js';

/**
 * Redis keys of the start suggestions. Kept apart from `service.ts` so that
 * account deletion and consent withdrawal can drop the cache without pulling
 * in sources, memory and the model facade.
 */
export const cacheKey = (userId: string) => `start-suggestions:v2:${userId}`;
export const lockKey = (userId: string) => `start-suggestions:lock:${userId}`;

/** Consent withdrawn or account deleted: the texts derive from the person's chats. */
export async function forgetStartSuggestions(userId: string): Promise<void> {
  await deleteCachedKey(cacheKey(userId));
}
