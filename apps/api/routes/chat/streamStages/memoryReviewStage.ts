/**
 * „Von selbst merken" in the stream: the automatic memory review COMPUTES next
 * to the answer and WRITES only when the answer is saved. Nothing may stay in
 * the memory without a saved message that carries its chip.
 *
 * - `startMemoryReview` runs right after `buildStreamContext`, never awaited.
 *   It only plans (`memoryReview.plan`); a failure settles as „nothing".
 * - The persist stage then has three cases:
 *   1. the plan is ready before `done` → `applyMemoryReviewNow` writes, bounded
 *      by `EARLY_APPLY_LIMIT_MS` (`withinEarlyLimit`). In time: the chip goes
 *      out as `memory_changes` and `memoryChanges` rides along into the message
 *      metadata. Too slow: the same in-flight apply is handed to
 *      `settleMemoryChanges` after the persist and attached late. Either way,
 *      if the message was then not saved, the changes are rolled back;
 *   2. it is not ready → after the message is saved, `applyMemoryReviewLate`
 *      waits for it, writes, and attaches `memoryChanges` to the saved row
 *      with `jsonb_set` — the chip shows on the next load;
 *   3. no assistant message was saved → the plan is dropped, nothing written.
 * Paths that never reach the persist stage (early handlers, suspends, aborted
 * streams) never write either: the plan is simply never applied.
 *
 * Rolling back: an add is forgotten while it is still `auto` (one the person
 * edited meanwhile stays), a replace gets its previous text back
 * (`AppliedChange.previousText`).
 */
import { type MemoryChange } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  memoryReview as defaultMemoryReview,
  shouldReview,
  toWireChanges,
  type AppliedChange,
  type MemoryReview,
  type ReviewGate,
  type ReviewInput,
  type ReviewOp,
} from '../../../services/memory/memoryReview.js';
import { memoryService } from '../../../services/memory/memoryService.js';
import { createLogger } from '../../../utils/logger.js';
import { toJsonbParam } from '../services/jsonbParam.js';

const log = createLogger('MemoryReview');

/** How long a late review may still write after the answer was saved. */
const LATE_REVIEW_MAX_WAIT_MS = 90_000;
/** How long `done` and the persist write wait for an early apply (DB write
 *  plus, for a fact, embedding and Qdrant upsert — which have no timeout). */
export const EARLY_APPLY_LIMIT_MS = 3_000;

export interface MemoryReviewDeps {
  review: MemoryReview;
  /** Shared into a project („Für das Team") or by link — the review then stays out. */
  isSharedThread(threadId: string): Promise<boolean>;
  /** Attach the changes to the saved assistant row; false when it is gone. */
  attachChanges(messageId: string, changes: readonly MemoryChange[]): Promise<boolean>;
  /** Undo an add whose message could not carry it — only while the row is
   *  still `auto`; one the person edited in the meantime stays. */
  forget(userId: string, id: string): Promise<unknown>;
  /** Undo a replace: put the previous text back (auto rows of the scope only). */
  restore(userId: string, id: string, text: string, groupId: string | null): Promise<unknown>;
}

/**
 * Whether other people can read the thread: shared into a project (any
 * share, read-only too), shared by link (`share_mode`), public, or opened to
 * named people (`permissions`) — the same set the thread list calls shared.
 * `messagesController` hands `memoryChanges` to every reader, so a chip with
 * personal facts must never land in such a thread.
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

const defaultDeps: MemoryReviewDeps = {
  review: defaultMemoryReview,
  isSharedThread,
  async attachChanges(messageId, changes) {
    // After `finalizeAssistantMessage`, which replaces `tool_results` whole.
    const rows = (await getPostgresInstance().query(
      `UPDATE chat_messages
       SET tool_results = jsonb_set(tool_results, '{memoryChanges}', $2::jsonb)
       WHERE id = $1 AND role = 'assistant' AND jsonb_typeof(tool_results) = 'object'
       RETURNING id`,
      [messageId, toJsonbParam([...changes])]
    )) as { id: string }[];
    return rows.length === 1;
  },
  forget: (userId, id) => memoryService.removeAuto(userId, id),
  restore: (userId, id, text, groupId) => memoryService.replaceAuto(userId, id, text, groupId),
};

export interface MemoryReviewRun {
  userId: string;
  groupId: string | null;
  threadId: string;
  /** The plan once it settled; null while the review still runs. */
  ready(): readonly ReviewOp[] | null;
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
  let plan: readonly ReviewOp[] | null = null;
  const settled = (async (): Promise<readonly ReviewOp[]> => {
    if (await deps.isSharedThread(threadId)) return [];
    return deps.review.plan({
      userId: args.userId,
      groupId: args.groupId,
      messages: args.messages,
      lastIsPaste: args.lastIsPaste,
      ...(args.signal && { signal: args.signal }),
    });
  })()
    .catch((err: unknown) => {
      log.warn(`[MemoryReview] review dropped: ${err instanceof Error ? err.message : err}`);
      return [] as readonly ReviewOp[];
    })
    .then((ops) => {
      plan = ops;
      return ops;
    });
  return {
    userId: args.userId,
    groupId: args.groupId,
    threadId,
    ready: () => plan,
    settled,
    deps,
  };
}

/** Writes the plan. `[]` when nothing was written or the write failed (the
 *  answer goes on either way). Never rejects. */
export async function applyMemoryReviewNow(
  run: MemoryReviewRun,
  ops: readonly ReviewOp[]
): Promise<AppliedChange[]> {
  try {
    return await run.deps.review.apply(run.userId, run.groupId, run.threadId, ops);
  } catch (err) {
    log.warn(`[MemoryReview] apply failed: ${err instanceof Error ? err.message : err}`);
    return [];
  }
}

/** The early apply's result if it settles within `limitMs`, else null — the
 *  apply keeps running and goes to `settleMemoryChanges` later. */
export async function withinEarlyLimit(
  applying: Promise<AppliedChange[]>,
  limitMs: number = EARLY_APPLY_LIMIT_MS
): Promise<AppliedChange[] | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), limitMs);
  });
  try {
    return await Promise.race([applying, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Undo written changes: forget adds, put the previous text of replaces back.
 *  Never throws; a failed undo is logged. */
export async function rollbackMemoryChanges(
  run: MemoryReviewRun,
  changes: readonly AppliedChange[]
): Promise<void> {
  for (const c of changes) {
    try {
      if (c.action === 'added') await run.deps.forget(run.userId, c.id);
      else if (c.previousText !== null) {
        await run.deps.restore(run.userId, c.id, c.previousText, run.groupId);
      } else log.warn(`[MemoryReview] cannot restore ${c.id}: previous text unknown`);
    } catch (err) {
      log.warn(
        `[MemoryReview] rollback of ${c.id} failed: ${err instanceof Error ? err.message : err}`
      );
    }
  }
}

/**
 * Waits for an apply (bounded) and makes its changes visible on `messageId`,
 * or takes them back when there is no saved message or the row cannot carry
 * them. Never throws.
 */
export async function settleMemoryChanges(
  run: MemoryReviewRun,
  messageId: string | null,
  applying: Promise<AppliedChange[]>
): Promise<void> {
  try {
    const changes = await applying;
    if (changes.length === 0) return;
    if (messageId) {
      const attached = await run.deps
        .attachChanges(messageId, toWireChanges(changes))
        .catch((err: unknown) => {
          log.warn(`[MemoryReview] attach failed: ${err instanceof Error ? err.message : err}`);
          return false;
        });
      if (attached) return;
    }
    log.warn(`[MemoryReview] no saved message ${messageId ?? '—'} — taking the changes back`);
    await rollbackMemoryChanges(run, changes);
  } catch (err) {
    log.warn(`[MemoryReview] settle failed: ${err instanceof Error ? err.message : err}`);
  }
}

/**
 * Case 2: the answer is saved as `messageId`; wait for the review (bounded),
 * write, and attach the changes to that row. Never throws.
 */
export async function applyMemoryReviewLate(
  run: MemoryReviewRun,
  messageId: string
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LATE_REVIEW_MAX_WAIT_MS);
  });
  try {
    const ops = await Promise.race([run.settled, timeout]);
    if (!ops || ops.length === 0) return;
    await settleMemoryChanges(run, messageId, applyMemoryReviewNow(run, ops));
  } catch (err) {
    log.warn(`[MemoryReview] late apply failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    clearTimeout(timer);
  }
}
