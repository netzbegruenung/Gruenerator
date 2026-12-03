/**
 * The honesty note for a memory request („merk dir …") that this turn cannot
 * honour. Without it the model confirmed „gespeichert" into the void.
 *
 * Single-pass never has the `memory` tool, so it always needs the note on a
 * memory request. The loop has the tool exactly when memory is on — there the
 * note is only needed when memory is off (profile switch or „Temporärer Chat").
 */
import { looksLikeMemoryRequest } from '../../../services/memory/memoryRequest.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

type NoteState = Pick<ChatGraphState, 'memoryEnabled' | 'temporaryChat'>;

export function memoryUnavailableNote(
  state: NoteState,
  lastUserText: string,
  path: 'single_pass' | 'loop'
): string {
  if (!looksLikeMemoryRequest(lastUserText)) return '';
  if (path === 'loop' && state.memoryEnabled) return '';
  const reason = state.temporaryChat
    ? ' — dies ist ein temporärer Chat, er läuft ohne Gedächtnis'
    : state.memoryEnabled
      ? ''
      : ' — das Gedächtnis ist in den Einstellungen ausgeschaltet';
  const advice = state.temporaryChat
    ? ' und dass ein temporärer Chat nichts behält; wer es dauerhaft speichern will, wiederholt es in einem normalen Chat'
    : state.memoryEnabled
      ? ' und schlage vor, es in einer neuen Nachricht ohne Anhang oder Notebook zu wiederholen'
      : ' und dass das Gedächtnis unter Einstellungen → Erinnerungen eingeschaltet werden kann';
  return `\n\nHINWEIS ZUM GEDÄCHTNIS: In diesem Turn kann NICHTS gespeichert werden${reason}. Bestätige KEINE Speicherung. Sag knapp, dass du dir das gerade nicht merken kannst${advice}. Erledige den Rest der Nachricht normal.`;
}
