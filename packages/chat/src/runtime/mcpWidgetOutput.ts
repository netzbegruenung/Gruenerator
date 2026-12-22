/**
 * Was ein MCP-App-Widget als `ui/notifications/tool-result` bekommt.
 *
 * `part.result` eines Systemkonnektors ist fürs Modell geformt: `content` ist
 * ein gekürzter String, dazu `ok`/`summary` für die Statuszeile und der
 * Widget-Zeiger `uiResource`. Die Daten, die das Widget rendert
 * (`structuredContent`), stecken in diesem Zeiger
 * (`apps/api/routes/chat/agents/managedMcpCatalog.ts`). Ein Widget liest nach
 * der MCP-Apps-Spezifikation aber ein `CallToolResult`: `content` als Liste
 * von Blöcken und `structuredContent` auf oberster Ebene. Das baut diese
 * Funktion; das Ergebnis fürs Modell bleibt unverändert.
 *
 * `undefined` heißt: kein Widget-Zeiger, das Widget bekommt `part.result` wie
 * bisher.
 */
export interface McpWidgetOutput {
  content: unknown[];
  structuredContent?: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toMcpWidgetOutput(result: unknown): McpWidgetOutput | undefined {
  if (!isRecord(result) || !isRecord(result.uiResource)) return undefined;
  const { content } = result;
  const { structuredContent } = result.uiResource;
  return {
    content:
      typeof content === 'string'
        ? [{ type: 'text', text: content }]
        : Array.isArray(content)
          ? content
          : [],
    ...(isRecord(structuredContent) ? { structuredContent } : {}),
  };
}
