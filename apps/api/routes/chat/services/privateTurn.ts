/**
 * Chats, die Kalender- oder Meeting-Inhalte gelesen haben, schicken an Langfuse
 * nur noch Modell, Dauer und Token-Zahlen — auch in späteren Turns und nach
 * einer Pause. Der Zustand trägt die Markierung über die Pause, die gespeicherten
 * Werkzeugaufrufe tragen sie über die Turns.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService/PostgresService.js';
import { hideTraceContent } from '../../../services/telemetry/langfuseTelemetry.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

/** Werkzeuge, deren Ergebnis einen Chat privat macht. */
export const PRIVATE_CONTENT_TOOLS = [
  'kalender_lesen',
  'meetings_lesen',
  'terminumfrage_kalender_abgleichen',
] as const;

export async function threadHoldsPrivateContent(threadId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ held: boolean }>(
    `SELECT EXISTS (
       SELECT 1
         FROM chat_messages m,
              jsonb_array_elements(
                CASE WHEN jsonb_typeof(m.tool_results->'toolCalls') = 'array'
                     THEN m.tool_results->'toolCalls' ELSE '[]'::jsonb END
              ) tc
        WHERE m.thread_id = $1 AND m.role = 'assistant' AND tc->>'toolName' = ANY($2::text[])
     ) AS held`,
    [threadId, [...PRIVATE_CONTENT_TOOLS]]
  );
  return rows[0]?.held === true;
}

/** Vor dem Lesen rufen: markiert Zustand und laufenden Trace. */
export function markPrivateTurn(state: ChatGraphState): void {
  state.privateContent = true;
  hideTraceContent();
}
