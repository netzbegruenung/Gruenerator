/**
 * „Von selbst merken" in the stream: the automatic memory review COMPUTES next
 * to the answer and WRITES only when the answer is saved.
 *
 * - `startMemoryReview` runs right after `buildStreamContext`, never awaited.
 *   It only plans (`memoryReview.plan`); a failure settles as „nothing".
 * - The persist stage then has three cases:
 *   1. the plan is ready before `done` → `applyMemoryReviewNow` writes, the
 *      chip goes out as `memory_changes`, and `memoryChanges` rides along into
 *      the message metadata (the persist write starts after that);
 *   2. it is not ready → after the message is saved, `applyMemoryReviewLate`
 *      waits for it, writes, and attaches `memoryChanges` to the saved row
 *      with `jsonb_set` — the chip shows on the next load;
 *   3. no assistant message was saved → the plan is dropped, nothing written.
 * Paths that never reach the persist stage (early handlers, suspends, aborted
 * streams) never write either: the plan is simply never applied.
 */
import { type MemoryChange } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  memoryReview as defaultMemoryReview,
  shouldReview,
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

export interface MemoryReviewDeps {
  review: MemoryReview;
  /** Shared into a project („Für das Team") — the review then stays out. */
  isSharedThread(threadId: string): Promise<boolean>;
  /** Attach the changes to the saved assistant row; false when it is gone. */
  attachChanges(messageId: string, changes: readonly MemoryChange[]): Promise<boolean>;
  /** Undo an add whose message could not carry it. */
  forget(userId: string, id: string): Promise<unknown>;
}

const defaultDeps: MemoryReviewDeps = {
  review: defaultMemoryReview,
  async isSharedThread(threadId) {
    // Any share counts, read-only too: the review never learns from a thread
    // other people can see or write into.
    const rows = await getPostgresInstance().query(
      `SELECT 1 FROM group_content_shares
       WHERE content_type = 'chat_threads' AND content_id = $1::text
       LIMIT 1`,
      [threadId]
    );
    return rows.length > 0;
  },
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
  forget: (userId, id) => memoryService.remove(userId, id),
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
 * caller.
 */
export function startMemoryReview(
  args: {
    userId: string;
    threadId: string | undefined;
    groupId: string | null;
    messages: ReviewInput['messages'];
    lastIsPaste: boolean;
    gate: ReviewGate;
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

/** Case 1: the plan is ready — write it now. `[]` when nothing was written
 *  or the write failed (the answer goes on either way). */
export async function applyMemoryReviewNow(
  run: MemoryReviewRun,
  ops: readonly ReviewOp[]
): Promise<MemoryChange[]> {
  try {
    return await run.deps.review.apply(run.userId, run.groupId, run.threadId, ops);
  } catch (err) {
    log.warn(`[MemoryReview] apply failed: ${err instanceof Error ? err.message : err}`);
    return [];
  }
}

/**
 * Case 2: the answer is saved as `messageId`; wait for the review (bounded),
 * write, and attach the changes to that row. If the row cannot carry them,
 * the adds are taken back so nothing stays in the memory without its chip.
 * Never throws.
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
    const changes = await applyMemoryReviewNow(run, ops);
    if (changes.length === 0) return;
    const attached = await run.deps.attachChanges(messageId, changes).catch((err: unknown) => {
      log.warn(`[MemoryReview] attach failed: ${err instanceof Error ? err.message : err}`);
      return false;
    });
    if (attached) return;
    log.warn(`[MemoryReview] message ${messageId} gone — taking the added entries back`);
    for (const c of changes) {
      if (c.action === 'added') await run.deps.forget(run.userId, c.id);
    }
  } catch (err) {
    log.warn(`[MemoryReview] late apply failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    clearTimeout(timer);
  }
}
