/**
 * „Von selbst merken" in the stream: the automatic memory review COMPUTES next
 * to the answer and WRITES only after the answer was saved. Nothing of it is
 * shown in the chat — the entries appear in Einstellungen → Erinnerungen.
 *
 * - `startMemoryReview` runs right after `buildStreamContext`, never awaited.
 *   It only plans (`memoryReview.plan`); a failure settles as „nothing".
 * - The persist stage calls `applyMemoryReviewAfterPersist` once the assistant
 *   message was saved and not discarded — after the stream ended, never
 *   awaited. It waits for the plan (bounded) and writes it.
 * Every other path (no saved message, early handlers, suspends, aborted
 * streams) never writes: the plan is simply never applied.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  memoryReview as defaultMemoryReview,
  shouldReview,
  type MemoryReview,
  type ReviewGate,
  type ReviewInput,
  type ReviewOp,
} from '../../../services/memory/memoryReview.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('MemoryReview');

/** How long the review may still take after the answer was saved. */
const REVIEW_MAX_WAIT_MS = 90_000;

export interface MemoryReviewDeps {
  review: MemoryReview;
  /** Shared into a project („Für das Team") or by link — the review then stays out. */
  isSharedThread(threadId: string): Promise<boolean>;
  /** How many of the person's latest turns the review may read. */
  countReviewableTurns(threadId: string, userId: string): Promise<number>;
}

/**
 * Whether other people can read the thread: shared into a project (any
 * share, read-only too), shared by link (`share_mode`), public, or opened to
 * named people (`permissions`) — the same set the thread list calls shared.
 * The review does not learn about a person from a chat other people take
 * part in or can read.
 */
export async function isSharedThread(threadId: string): Promise<boolean> {
  const rows = (await getPostgresInstance().query(
    `SELECT (
       EXISTS (
         SELECT 1 FROM group_content_shares
         WHERE content_type = 'chat_threads' AND content_id = $1::text
       )
       OR EXISTS (
         SELECT 1 FROM chat_threads
         WHERE id = $2::uuid AND deleted_at IS NULL
           AND (
             COALESCE(share_mode, 'private') <> 'private'
             OR is_public = true
             OR COALESCE(permissions, '{}'::jsonb) <> '{}'::jsonb
           )
       )
     ) AS shared`,
    [threadId, threadId]
  )) as { shared: boolean }[];
  return rows[0]?.shared === true;
}

/**
 * How many of the latest user messages are the person's own AND were written
 * with memory allowed. The review reads the last turns of the history the
 * client sent, and that can hold turns it must not learn from:
 *  - a kept „Temporärer Chat": everything before `kept_at`;
 *  - a copied chat: what other people wrote in the original.
 * The current message is stored before the review starts, so it counts.
 */
export async function countReviewableTurns(threadId: string, userId: string): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `SELECT count(*)::int AS turns
       FROM chat_messages m
       JOIN chat_threads t ON t.id = m.thread_id AND t.deleted_at IS NULL
      WHERE m.thread_id = $1::uuid AND m.role = 'user' AND m.user_id = $2::uuid
        AND (t.kept_at IS NULL OR m.created_at > t.kept_at)
        AND NOT EXISTS (
          SELECT 1 FROM chat_messages o
           WHERE o.thread_id = m.thread_id AND o.role = 'user'
             AND o.user_id IS DISTINCT FROM m.user_id AND o.created_at >= m.created_at
        )`,
    [threadId, userId]
  )) as { turns: number }[];
  return rows[0]?.turns ?? 0;
}

/** The history from the `turns`-th last user message on. */
export function lastUserTurns(
  messages: ReviewInput['messages'],
  turns: number
): ReviewInput['messages'] {
  const userIdx = messages.flatMap((m, i) => (m.role === 'user' ? [i] : []));
  return turns >= userIdx.length ? messages : messages.slice(userIdx[userIdx.length - turns]);
}

const defaultDeps: MemoryReviewDeps = {
  review: defaultMemoryReview,
  isSharedThread,
  countReviewableTurns,
};

export interface MemoryReviewRun {
  userId: string;
  groupId: string | null;
  threadId: string;
  /** Settles with the plan — `[]` on any failure. Never rejects. */
  settled: Promise<readonly ReviewOp[]>;
  deps: MemoryReviewDeps;
}

/**
 * Starts the review when `shouldReview` lets it, otherwise returns null and
 * nothing runs (no query, no model call). Never throws, never awaited by the
 * caller. `signal` (the turn's cancel) stops the model call.
 */
export function startMemoryReview(
  args: {
    userId: string;
    threadId: string | undefined;
    groupId: string | null;
    messages: ReviewInput['messages'];
    lastIsPaste: boolean;
    gate: ReviewGate;
    signal?: AbortSignal;
  },
  deps: MemoryReviewDeps = defaultDeps
): MemoryReviewRun | null {
  const { threadId } = args;
  if (!threadId || !shouldReview(args.gate)) return null;
  const settled = (async (): Promise<readonly ReviewOp[]> => {
    if (await deps.isSharedThread(threadId)) return [];
    const turns = await deps.countReviewableTurns(threadId, args.userId);
    if (turns === 0) return [];
    return deps.review.plan({
      userId: args.userId,
      groupId: args.groupId,
      messages: lastUserTurns(args.messages, turns),
      lastIsPaste: args.lastIsPaste,
      ...(args.signal && { signal: args.signal }),
    });
  })().catch((err: unknown) => {
    log.warn(`[MemoryReview] review dropped: ${err instanceof Error ? err.message : err}`);
    return [] as readonly ReviewOp[];
  });
  return { userId: args.userId, groupId: args.groupId, threadId, settled, deps };
}

/**
 * Called only after the assistant message of the turn was saved: waits for
 * the plan (bounded) and writes it. Never throws — a failed or late review is
 * logged and dropped.
 */
export async function applyMemoryReviewAfterPersist(run: MemoryReviewRun): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), REVIEW_MAX_WAIT_MS);
  });
  try {
    const ops = await Promise.race([run.settled, timeout]);
    if (ops === null) {
      log.warn('[MemoryReview] review slower than its limit — dropped');
      return;
    }
    if (ops.length === 0) return;
    const written = await run.deps.review.apply(run.userId, run.groupId, run.threadId, ops);
    if (written.length > 0) log.info(`[MemoryReview] wrote ${written.length} automatic entries`);
  } catch (err) {
    log.warn(`[MemoryReview] apply failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    clearTimeout(timer);
  }
}
