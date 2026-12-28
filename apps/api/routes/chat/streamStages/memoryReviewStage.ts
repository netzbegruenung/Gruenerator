/**
 * „Von selbst merken" in the stream: the automatic memory review COMPUTES next
 * to the answer and WRITES only after the answer was saved. When it wrote
 * something, the saved answer is marked and open tabs are told, so the line
 * „Gedächtnis aktualisiert" appears under it; what was kept is shown only in
 * Einstellungen → Erinnerungen.
 *
 * - `startMemoryReview` runs right after `buildStreamContext`, never awaited.
 *   It only plans (`memoryReview.plan`); a failure settles as „nothing".
 * - The persist stage calls `applyMemoryReviewAfterPersist` once the assistant
 *   message was saved and not discarded — after the stream ended, never
 *   awaited. It waits for the plan (bounded), writes it and announces it.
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
import { publishMemoryUpdated } from '../../../services/notifications/notificationPubSub.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('MemoryReview');

/** How long the review may still take after the answer was saved. */
const REVIEW_MAX_WAIT_MS = 90_000;

export interface MemoryReviewDeps {
  review: MemoryReview;
  /** The „Von selbst merken" switch. */
  isAutoEnabled(userId: string): Promise<boolean>;
  /** Other people can read the chat — the review then stays out. */
  isSharedThread(threadId: string): Promise<boolean>;
  /** How many of the person's latest turns the review may read. */
  countReviewableTurns(threadId: string, userId: string): Promise<number>;
  /** Marks the saved answer and tells the person's open tabs. */
  announce(messageId: string, userId: string): Promise<void>;
}

/**
 * The switch from the profile row, not from the session: Better Auth freezes
 * the user into the session for up to 30 days (betterAuthSessionUser.ts), so a
 * changed default would not reach anyone who is logged in.
 */
export async function isAutoEnabled(userId: string): Promise<boolean> {
  const rows = (await getPostgresInstance().query(
    `SELECT memory_auto_enabled FROM profiles WHERE id = $1::uuid`,
    [userId]
  )) as { memory_auto_enabled: boolean }[];
  return rows[0]?.memory_auto_enabled === true;
}

/**
 * `memoryUpdatedFor` holds the person, not a flag: the row can be read by
 * others later (chat shared into a project, copied chat), and the line is only
 * true for the person whose memory changed (messagesController.ts compares).
 */
export async function announceMemoryUpdate(messageId: string, userId: string): Promise<void> {
  await getPostgresInstance().query(
    `UPDATE chat_messages
        SET tool_results = COALESCE(tool_results, '{}'::jsonb)
                           || jsonb_build_object('memoryUpdatedFor', $2::text)
      WHERE id = $1::uuid
        AND (tool_results IS NULL OR jsonb_typeof(tool_results) = 'object')`,
    [messageId, userId]
  );
  await publishMemoryUpdated(userId, messageId);
}

/**
 * Whether other people can read the thread: shared into a project (any
 * share, read-only too), shared by link (`share_mode`), public, opened to
 * named people (`permissions`), or the chat of a document or board (`doc_id`):
 * that is one chat for everyone who may open it, and it counts before the
 * document is shared, because it can be shared later. A website chat
 * (`site_id`) belongs to one person and stays private. A thread that does not
 * exist or is in the Papierkorb counts as shared.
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
       OR NOT EXISTS (
         SELECT 1 FROM chat_threads
         WHERE id = $2::uuid AND deleted_at IS NULL
           AND doc_id IS NULL
           AND COALESCE(share_mode, 'private') = 'private'
           AND is_public IS NOT TRUE
           AND COALESCE(permissions, '{}'::jsonb) = '{}'::jsonb
       )
     ) AS shared`,
    [threadId, threadId]
  )) as { shared: boolean }[];
  return rows[0]?.shared !== false;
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
  isAutoEnabled,
  isSharedThread,
  countReviewableTurns,
  announce: announceMemoryUpdate,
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
    if (!(await deps.isAutoEnabled(args.userId))) return [];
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
 * the plan (bounded), writes it and announces it on that message. Never throws —
 * a failed or late review is logged and dropped.
 */
export async function applyMemoryReviewAfterPersist(
  run: MemoryReviewRun,
  messageId: string
): Promise<void> {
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
    if (written.length === 0) return;
    log.info(`[MemoryReview] wrote ${written.length} automatic entries`);
    await run.deps.announce(messageId, run.userId);
  } catch (err) {
    log.warn(`[MemoryReview] apply failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    clearTimeout(timer);
  }
}
