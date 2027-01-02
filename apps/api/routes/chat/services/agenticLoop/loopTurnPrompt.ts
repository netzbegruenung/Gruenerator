import { buildTurnPrompt } from '../../../../agents/langgraph/ChatGraph/index.js';
import { memoryUnavailableNote } from '../../streamStages/memoryNote.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';

export interface LoopTurnPrompt {
  /** Nur, was über Turns gleich bleibt — die erste System-Nachricht. */
  systemMessage: string;
  /** Alles andere (Datum, Nutzerkontext, Quellen, Antwort-Regeln, Rückblick) — die zweite. */
  turnContext: string | null;
  /** Der eingefügte Text geht in die Nachricht, nicht in den Prompt (#5431). */
  turnPaste: string | null;
}

/**
 * Der Prompt eines Loop-Zugs, für den ersten Durchlauf wie für die Fortsetzung
 * nach einer Pause. Beide bauen ihn hier: Der Anbieter rendert die Werkzeug-
 * Schemata direkt hinter der ersten System-Nachricht, und schon ein anderes
 * Zeichen darin kostet den Prefix-Cache für beides (#7152).
 */
export async function buildLoopTurnPrompt(
  state: ChatGraphState,
  lastUserText: string
): Promise<LoopTurnPrompt> {
  // `retrievalExpected`: this prompt is written before the loop calls a
  // single tool, so the citation count it would otherwise read is 0 on
  // every agentic turn — not because the answer will be thin, but because
  // the search has not happened yet.
  const { systemMessage, turnBlocks, turnPaste } = await buildTurnPrompt(state, {
    retrievalExpected: true,
    loop: true,
    recallAsMessage: true,
    turnBlocksAsMessage: true,
  });
  const turnParts = [
    turnBlocks,
    // Memory off (switch or „Temporärer Chat") leaves the loop without the
    // `memory` tool; a „merk dir" must not be confirmed into the void.
    memoryUnavailableNote(state, lastUserText, 'loop').trim(),
    state.chatHistoryContext ?? null,
  ].filter((part): part is string => !!part);
  return { systemMessage, turnContext: turnParts.join('\n\n') || null, turnPaste };
}
