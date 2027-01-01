/**
 * Chat Memory Service for Grünerator
 *
 * Provides Redis-based short-term memory for chat conversations.
 * Stores conversation history for AI context while frontend maintains
 * its own localStorage for UI display.
 *
 * Key features:
 * - 24-hour TTL (auto-expiry)
 * - Trimmed to last 20 messages
 * - Per-user conversation storage
 * - No synchronization with frontend needed
 */

import { redisClient } from '../../utils/redis/index.js';

/**
 * Clear conversation history for a user
 * @param userId - User ID
 * @returns Success status
 */
export async function clearConversation(userId: string): Promise<boolean> {
  if (!userId) {
    return false;
  }

  try {
    const key = `chat:${userId}`;
    const result = await redisClient.del(key);
    const numDeleted = typeof result === 'number' ? result : parseInt(result, 10);

    console.log(
      `[ChatMemory] Cleared conversation for ${userId}: ${numDeleted > 0 ? 'success' : 'no data found'}`
    );
    return numDeleted > 0;
  } catch (error) {
    console.error('[ChatMemory] Error clearing conversation:', error);
    return false;
  }
}
