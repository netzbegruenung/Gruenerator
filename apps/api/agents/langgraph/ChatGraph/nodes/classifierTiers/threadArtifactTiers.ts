/**
 * Who a follow-up on one of the thread's artifacts is addressed to.
 */

import {
  namesDocumentTarget,
  namesSheetTarget,
} from '../../../../../routes/chat/services/editAddressee.js';
import { orderText } from '../../../../../routes/chat/services/orderText.js';
import { stripQuotedSpans } from '../fastPathGuards.js';

import type { ChatGraphState } from '../../types.js';

/**
 * Hat eine Dokument- bzw. Tabellen-Bearbeitung in Tier 2.7 einen ADRESSATEN:
 * das Artefakt kam im Turn direkt davor (gebaut oder bearbeitet), oder der
 * Auftrag nennt es („das Dokument", „in der Tabelle", sein Titel)?
 *
 * `last_tool_context` überschreibt erst das nächste Artefakt, und
 * `DOC_MODIFY_PATTERN` feuert auf einzelne Verben — zehn Turns nach einem
 * Dokument wurde „Verbesser meine Formulierung: …" zu `modify_doc` (#3941).
 * Das offene Dokument fehlt hier absichtlich: mit `currentDocument` oder einem
 * Dokument-Chat entscheidet Tier 1 (`edit_current_doc`), und Tier 2.7 steht
 * dann ohnehin still.
 */
export function docFollowUpAddressed(
  state: ChatGraphState,
  kind: 'document' | 'sheet',
  text: string,
  target: { ref?: string | null; label?: string | null }
): boolean {
  // „Kam direkt davor" gilt nur für GENAU das Artefakt, auf das
  // `last_tool_context` zeigt — `lastTurnEditables` kennt nur die Art. Mit zwei
  // Dokumenten im Thread konnte die Modell-Wahl (`resolveEditTarget`) sonst das
  // ältere nehmen, und die Art des neueren stand dafür ein (Claude-Review #3949).
  // Eine Bearbeitung setzt `last_tool_context` nicht neu: nach der Bearbeitung
  // eines älteren Dokuments muss der nächste Auftrag es wieder nennen.
  if (
    state.lastTurnEditables?.includes(kind) === true &&
    target.ref != null &&
    target.ref === state.lastToolContext?.ref
  ) {
    return true;
  }
  const order = stripQuotedSpans(orderText(text));
  const title = target.label ?? null;
  return kind === 'document' ? namesDocumentTarget(order, title) : namesSheetTarget(order, title);
}
