/**
 * Chats, die Kalender- oder Meeting-Inhalte gelesen haben, schicken an Langfuse
 * nur noch Modell, Dauer und Token-Zahlen — auch in späteren Turns und nach
 * einer Pause. Der Zustand trägt die Markierung über die Pause,
 * `chat_threads.holds_private_content` über die Turns. Sie wird nie
 * zurückgenommen.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService/PostgresService.js';
import { hideTraceContent } from '../../../services/telemetry/langfuseTelemetry.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

interface PrivateTurnCtx {
  state: ChatGraphState;
  threadId?: string | null;
}

export async function threadHoldsPrivateContent(threadId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ holds_private_content: boolean }>(
    `SELECT holds_private_content FROM chat_threads WHERE id = $1`,
    [threadId]
  );
  return rows[0]?.holds_private_content === true;
}

/**
 * Vor dem Lesen rufen und abwarten: Zustand und laufender Trace sind sofort
 * markiert, der Chat danach. Scheitert das Schreiben, wirft es — dann darf
 * nichts gelesen werden.
 */
export async function markPrivateTurn({ state, threadId }: PrivateTurnCtx): Promise<void> {
  state.privateContent = true;
  hideTraceContent();
  if (!threadId) return;
  await getPostgresInstance().query(
    `UPDATE chat_threads SET holds_private_content = TRUE WHERE id = $1`,
    [threadId]
  );
}

/** Rückgriff: bevor Text aus anderen Chats ins Modell geht. */
export async function markIfFromPrivateThreads(
  ctx: PrivateTurnCtx,
  sourceThreadIds: string[]
): Promise<void> {
  if (sourceThreadIds.length === 0) return;
  const rows = await getPostgresInstance().query<{ held: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM chat_threads WHERE id = ANY($1::uuid[]) AND holds_private_content
     ) AS held`,
    [sourceThreadIds]
  );
  if (rows[0]?.held) await markPrivateTurn(ctx);
}
