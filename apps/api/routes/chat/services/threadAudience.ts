import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { isSharedThread } from '../streamStages/memoryReviewStage.js';

/**
 * Ob andere mitlesen können. Der Chat eines Dokuments oder Boards (`doc_id`) ist
 * einer für alle, die es öffnen dürfen, auch bevor es geteilt ist. Was sich
 * nicht lesen lässt, zählt als geteilt.
 */
export async function othersMayReadThread(threadId: string): Promise<boolean> {
  try {
    const rows = (await getPostgresInstance().query(
      `SELECT doc_id FROM chat_threads WHERE id = $1::uuid AND deleted_at IS NULL`,
      [threadId]
    )) as { doc_id: string | null }[];
    const [thread] = rows;
    if (!thread || thread.doc_id) return true;
    return await isSharedThread(threadId);
  } catch {
    return true;
  }
}
