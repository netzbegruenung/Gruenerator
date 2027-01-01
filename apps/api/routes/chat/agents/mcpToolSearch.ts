/**
 * Werkzeugsuche für Server mit mehr Werkzeugen, als ein Request tragen darf.
 *
 * Bis 12/2026 montierte `mcpCatalog` die ersten 80 Werkzeuge in der Reihenfolge
 * des Servers und verwarf den Rest — Brevo listet 324 alphabetisch nach Bereich,
 * und „Zeig meine letzten E-Mail-Kampagnen" bekam kein einziges Kampagnen-
 * Werkzeug (#6445). Jetzt bleibt der Rest montiert, aber zurückgestellt: das
 * Modell findet ihn über `MCP_TOOL_SEARCH` und ruft ihn danach direkt.
 *
 * Vorbild ist Open WebUIs Tool Search (`backend/open_webui/utils/tool_search.py`,
 * gelesen am 09.12.2026): ein exakter Name gewinnt sofort, sonst Wortüberlappung
 * mit Name, Beschreibung und Parameternamen. Gesucht wird die Anfrage, die das
 * MODELL schreibt, nicht der Text der Person — die Übersetzung von „Kampagnen"
 * nach `campaign` macht das Modell, deshalb genügt ein Wortvergleich ohne
 * Embedding. Anders als Open WebUI gibt es kein `call_tool`: ein Treffer wird
 * freigeschaltet und läuft danach als gewöhnliches Werkzeug, mit eigener
 * Karte, Freigabe und Quelle.
 */

export const MCP_TOOL_SEARCH = 'mcp_werkzeuge_suchen';

/** Höchstens so viele Treffer schaltet eine Suche frei. */
export const MCP_TOOL_SEARCH_LIMIT = 8;

export interface SearchableTool {
  /** Der Name im Katalog (`m<serverKey>__…`). */
  providerName: string;
  /** Der Name beim Server. */
  remoteName: string;
  description: string;
  paramNames: readonly string[];
}

/** Kleinbuchstaben-Wörter, an `_`, `-`, Leerzeichen und camelCase getrennt. */
export function tokenize(text: string): string[] {
  return text
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2);
}

/**
 * Gleich, oder Singular/Plural (campaign/campaigns): eines ist Präfix des
 * anderen ab vier Zeichen, und es fehlen höchstens zwei Buchstaben. Ohne die
 * Grenze passte „senders" auf jedes `send_…`-Werkzeug und schob
 * `senders_get_senders` hinter drei Versand-Werkzeuge (live, 09.12.2026).
 */
function matches(query: string, token: string): boolean {
  if (query === token) return true;
  const [short, long] = query.length <= token.length ? [query, token] : [token, query];
  return short.length >= 4 && long.length - short.length <= 2 && long.startsWith(short);
}

/**
 * Die besten Treffer für `query`, stärkste zuerst; bei Gleichstand gilt die
 * Reihenfolge des Servers. Ein Wort im Namen zählt dreifach.
 */
export function rankTools(
  query: string,
  tools: readonly SearchableTool[],
  limit = MCP_TOOL_SEARCH_LIMIT
): SearchableTool[] {
  const trimmed = query.trim();
  const exact = tools.find((t) => t.remoteName === trimmed || t.providerName === trimmed);
  if (exact) return [exact];

  const queryTokens = [...new Set(tokenize(trimmed))];
  if (queryTokens.length === 0) return [];

  const scored = tools.map((tool, index) => {
    const nameTokens = tokenize(tool.remoteName);
    const otherTokens = tokenize(`${tool.description} ${tool.paramNames.join(' ')}`);
    let score = 0;
    for (const q of queryTokens) {
      if (nameTokens.some((t) => matches(q, t))) score += 3;
      else if (otherTokens.some((t) => matches(q, t))) score += 1;
    }
    return { tool, index, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((s) => s.tool);
}
