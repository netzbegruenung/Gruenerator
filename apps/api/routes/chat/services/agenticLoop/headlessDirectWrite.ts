/**
 * Direct writes for headless background runs (recurring tasks with
 * `allow_writes` opt-in).
 *
 * Confirm-card actions are interactive by design: the card is stored against a
 * thread and waits for a click. A background run has no thread, so those tools
 * used to hard-refuse ("in diesem Kontext nicht möglich") — e.g. `boards_tasks`
 * add_card could never create a card from a recurring task. With the task's
 * opt-in, CREATE-type actions instead execute immediately through the same
 * `executeAction` the confirm click runs, so chat and background share one
 * execution path and the board history / run log keep the audit trail.
 *
 * Deletes, shares, visibility changes and publishes are deliberately NOT in
 * HEADLESS_DIRECT_WRITE_TYPES: they stay refused in background runs.
 */
import { toUserFacingMessage } from '../../../../utils/errors/userFacing.js';

import type {
  ChatGraphState,
  PendingAction,
} from '../../../../agents/langgraph/ChatGraph/types.js';

/** Confirm-action types a background run may execute directly when opted in. */
export const HEADLESS_DIRECT_WRITE_TYPES: ReadonlySet<PendingAction['type']> = new Set([
  'modify_board', // boards_tasks add_card — the only modify_board producer
  'create_group',
  'create_recurring_task',
  'add_cloud_connection',
  'attach_wolke_folder',
]);

export type HeadlessDirectResult = { ok: true; note: string; url?: string } | { error: string };

type HeadlessExecutor = (action: PendingAction) => Promise<{ message: string; url?: string }>;

// Dynamic import: confirmController imports tool modules (userAgentTools), so
// a static import from here would close a cycle.
const defaultExecutor: HeadlessExecutor = async (action) => {
  const { executeAction } = await import('../../confirmController.js');
  return executeAction(action);
};

/**
 * True when this pending action should run directly instead of becoming a
 * confirm card: headless (no thread) + task opted in + create-type action.
 */
export function isHeadlessDirectWrite(
  state: ChatGraphState,
  threadId: string | null,
  type: PendingAction['type']
): boolean {
  return (
    threadId == null && state.headlessAllowWrites === true && HEADLESS_DIRECT_WRITE_TYPES.has(type)
  );
}

/**
 * Run the pending action directly. Returns null when the normal confirm-card
 * path should handle it (interactive turn, no opt-in, or a non-create type).
 * Refusals from the executor surface as a readable `{ error }`, never as a throw.
 */
export async function maybeRunHeadlessDirectWrite(
  state: ChatGraphState,
  threadId: string | null,
  pending: PendingAction,
  execute: HeadlessExecutor = defaultExecutor
): Promise<HeadlessDirectResult | null> {
  if (!isHeadlessDirectWrite(state, threadId, pending.type)) return null;
  try {
    const res = await execute(pending);
    return { ok: true, note: res.message, ...(res.url ? { url: res.url } : {}) };
  } catch (err) {
    // ConfirmActionRefusal trägt einen kuratierten, user-facing Text —
    // toUserFacingMessage liest ihn aus, Rohtexte landen im Log statt hier.
    return { error: toUserFacingMessage(err, 'Die Aktion konnte nicht ausgeführt werden.') };
  }
}
