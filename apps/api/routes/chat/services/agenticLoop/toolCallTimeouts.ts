/**
 * Wie lange die Chat-Schleife auf einen Werkzeugaufruf wartet — je Werkzeug.
 *
 * Interne Werkzeuge mit langer, ehrlicher Laufzeit stehen namentlich in
 * `TOOL_TIMEOUT_OVERRIDES_MS`. Konnektor-Werkzeuge (MCP) haben dynamische Namen
 * (`m<key>__<tool>`) und erkennt man, wie bei `toolResultBudget`, an ihrem
 * Katalog-Etikett (`origin`). Für sie entscheidet der MCP-Client selbst
 * (`CALL_TIMEOUT_MS`, 30 s); die Schleife wartet ein wenig länger und ist nur
 * das Netz für einen Aufruf, der gar nicht zurückkommt.
 *
 * Bis 12/2026 galt für sie die allgemeine 20-s-Frist: die Schleife verwarf
 * einen Brevo-Aufruf nach 20 s, während der Client noch zehn Sekunden auf die
 * Antwort gewartet hätte (#6456).
 */
import { CALL_TIMEOUT_MS as MCP_CALL_TIMEOUT_MS } from '../../../../services/mcp/UserMCPClient.js';

import { TOOL_TIMEOUT_OVERRIDES_MS, type ToolLabel } from './types.js';

/** Luft über der Client-Frist: der Client meldet seine Zeitüberschreitung als
 *  Ergebnis, die Schleife soll ihm dabei nicht zuvorkommen. */
export const MCP_LOOP_SLACK_MS = 2_000;

/** Die Frist für ein Werkzeug, oder `null` (⇒ allgemeine `perCallTimeoutMs`). */
export function toolCallTimeoutMs(
  toolName: string,
  labels: ReadonlyMap<string, ToolLabel>
): number | null {
  const named = TOOL_TIMEOUT_OVERRIDES_MS[toolName];
  if (named != null) return named;
  if (labels.get(toolName)?.origin) return MCP_CALL_TIMEOUT_MS + MCP_LOOP_SLACK_MS;
  return null;
}
