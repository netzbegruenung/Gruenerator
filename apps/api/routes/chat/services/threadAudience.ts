import { isSharedThread } from '../streamStages/memoryReviewStage.js';

/**
 * Ob andere mitlesen können (`isSharedThread`, samt Dokument- und Board-Chats).
 * Was sich nicht lesen lässt, zählt als geteilt.
 */
export async function othersMayReadThread(threadId: string): Promise<boolean> {
  try {
    return await isSharedThread(threadId);
  } catch {
    return true;
  }
}
