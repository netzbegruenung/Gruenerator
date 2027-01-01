/**
 * „Chat behalten": turn a „Temporärer Chat" into a regular one.
 *
 * The switch is ONE conditional UPDATE. The sweeper's DELETE repeats
 * `is_temporary = true` (`purgeTemporaryThread`), so whichever of the two gets
 * the row lock first wins and the other one finds nothing: a kept thread is
 * never deleted, a deleted one is never reported as kept.
 *
 * `kept_at` stays on the row for good: messages written before it were written
 * under the promise "ohne Gedächtnis" and stay out of the memory
 * (`chatHistorySource`, `memoryReviewStage`).
 */
import { sanitizeMentionTokens } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { upsertThreadRecallPoint } from '../../../services/chat/threadRecallEmbeddingService.js';
import { generateThreadTitle } from '../../../services/chat/threadTitleService.js';
import { ownsThreadSql } from '../../../services/groups/projectThreadScope.js';
import { reportBackgroundError } from '../../../utils/reportBackgroundError.js';
import { ThreadId, UserId } from '../../../utils/types/branded.js';

import { TEMPORARY_THREAD_TITLE } from './temporaryThread.js';
import { getThreadAccessLevel } from './threadAccessService.js';

export const TEMPORARY_THREAD_GONE = 'Dieser temporäre Chat wurde bereits gelöscht.';

export type KeepThreadResult =
  { status: 'kept'; title: string | null } | { status: 'not_found' } | { status: 'forbidden' };

/**
 * Owner only. Idempotent: a chat that was kept already (second tab, repeated
 * click) answers with its title. Title, tags and recall point come from the
 * first exchange, because `seedThreadTitleIfUnnamed` skipped them while the
 * chat was temporary; without a finished answer yet, the running turn names
 * the thread itself when it is saved.
 */
export async function keepTemporaryThread(
  threadId: string,
  userId: string
): Promise<KeepThreadResult> {
  const level = await getThreadAccessLevel(ThreadId(threadId), UserId(userId));
  if (level === 'none') return { status: 'not_found' };
  if (level !== 'owner') return { status: 'forbidden' };

  const db = getPostgresInstance();
  const kept = await db.query<{ title: string | null }>(
    `UPDATE chat_threads
        SET is_temporary = false,
            kept_at = now(),
            title = CASE WHEN title = $3 THEN NULL ELSE title END
      WHERE id = $1 AND is_temporary = true AND deleted_at IS NULL
        AND ${ownsThreadSql('chat_threads', '$2')}
      RETURNING title`,
    [threadId, userId, TEMPORARY_THREAD_TITLE]
  );
  if (kept.length > 0) {
    return { status: 'kept', title: (await nameKeptThread(threadId)) ?? kept[0].title };
  }

  // Nothing updated: kept before, or the sweeper was faster.
  const rows = await db.query<{ title: string | null }>(
    `SELECT title FROM chat_threads
      WHERE id = $1 AND is_temporary = false AND deleted_at IS NULL`,
    [threadId]
  );
  return rows.length > 0 ? { status: 'kept', title: rows[0].title } : { status: 'not_found' };
}

/** The title written now; the AI title, the tags and the recall point follow
 *  in the background. The chat is kept already, so a failure here is reported
 *  and never turns the answer into an error. */
async function nameKeptThread(threadId: string): Promise<string | null> {
  const embedForRecall = (): void => {
    upsertThreadRecallPoint(threadId).catch((err: unknown) =>
      reportBackgroundError(err, { job: 'keep-temporary-thread-recall', threadId })
    );
  };
  try {
    const rows = await getPostgresInstance().query<{
      question: string | null;
      answer: string | null;
    }>(
      `SELECT (SELECT content FROM chat_messages
                WHERE thread_id = $1 AND role = 'user'
                ORDER BY created_at LIMIT 1) AS question,
              (SELECT content FROM chat_messages
                WHERE thread_id = $1 AND role = 'assistant' AND status = 'complete'
                  AND btrim(COALESCE(content, '')) <> ''
                ORDER BY created_at LIMIT 1) AS answer`,
      [threadId]
    );
    const { question, answer } = rows[0] ?? { question: null, answer: null };
    if (question === null || answer === null) return null;
    const title = await generateThreadTitle(
      threadId,
      sanitizeMentionTokens(question, 'label'),
      answer,
      { onAiSettled: embedForRecall }
    );
    if (title === null) embedForRecall();
    return title;
  } catch (err: unknown) {
    reportBackgroundError(err, { job: 'keep-temporary-thread-title', threadId });
    return null;
  }
}
