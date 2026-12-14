/**
 * `wolke_dateien` — die Wolke-Ordner der Person für MCP-Clients, nur lesend.
 *
 * Dasselbe Werkzeug wie `cloud_files` im Chat, mit zwei Schranken:
 * - Sichtbar ist nur eine EIGENE Wolke-Verbindung, an der die Person unter
 *   Einstellungen → Wolke „Über MCP abrufbar" eingeschaltet hat
 *   (`mcp_enabled`, Standard aus). Über ein Projekt geteilte Verbindungen,
 *   OneDrive und Google Drive bleiben draußen: ein MCP-Client trägt den Inhalt
 *   zu einem fremden Anbieter, das entscheidet nur, wem die Ablage gehört.
 * - Nur `list_connections`, `list`, `find`, `read` — Verbinden und Link-Prüfung
 *   bleiben in den Einstellungen.
 */
import { nextcloudShareProvider } from '../../services/files/index.js';
import { NextcloudShareManager } from '../../utils/integrations/nextcloud/shareManager.js';
import { makeCloudFilesTool } from '../chat/agents/cloudFileTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { UserLocale } from '../../agents/langgraph/ChatGraph/types.js';
import type { CloudRoot } from '../../services/files/index.js';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Tool } from 'ai';

export const WOLKE_MCP_TOOL = 'wolke_dateien';

/** Die eigenen, aktiven Wolke-Verbindungen mit MCP-Freigabe. */
export async function listMcpWolkeRoots(userId: string): Promise<CloudRoot[]> {
  const [links, roots] = await Promise.all([
    NextcloudShareManager.getShareLinks(userId),
    nextcloudShareProvider.listRoots(userId),
  ]);
  const allowed = new Set(links.filter((l) => l.mcp_enabled && l.is_active).map((l) => l.id));
  return roots.filter((r) => r.origin === 'own' && allowed.has(r.connectionId));
}

export const NO_MCP_CONNECTION =
  'Keine Wolke-Verbindung ist für MCP freigegeben. Die Person schaltet das je Verbindung unter Einstellungen → Wolke mit „Über MCP abrufbar" ein — sag ihr das.';

/**
 * `read` erdet im Chat über die Quellen-Registry; hier IST der Text das
 * Ergebnis. Die übrigen Antworten bleiben, wie sie sind.
 */
function renderResult(action: unknown, result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const r = result as Record<string, unknown>;
  if (action === 'list_connections' && r.connectionCount === 0) return { error: NO_MCP_CONNECTION };
  if (action === 'read' && typeof r.file === 'string' && typeof r.sources === 'string') {
    return [
      `# ${r.file}${typeof r.connection === 'string' ? ` (${r.connection})` : ''}`,
      r.sources,
      typeof r.note === 'string' ? `_${r.note}_` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  return result;
}

export function registerWolkeTools(
  server: McpServer,
  opts: { userId: string; userLocale: UserLocale }
): void {
  const base = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  const chatTool = makeCloudFilesTool({
    ...base,
    sourceRegistry: {
      ...base.sourceRegistry,
      register: (results) => results.map((r) => r.content).join('\n\n'),
    },
    listRoots: listMcpWolkeRoots,
  });
  const tool: Tool = {
    ...chatTool,
    execute: async (args: Record<string, unknown>, options) =>
      renderResult(args.action, await chatTool.execute!(args, options)),
  };

  registerAiTool(server, WOLKE_MCP_TOOL, tool, {
    title: 'Wolke-Ordner lesen',
    description: `Die Ordner der Grünen Wolke (Nextcloud), die die Person für MCP freigegeben hat, nur lesend: freigegebene Verbindungen auflisten (list_connections, mit den Notebooks, an denen Ordner hängen), Ordnerinhalt ansehen (list, mit recursive auch Unterordner), Dateien über Namen oder Endung finden (find) und den Text einer Datei lesen (read). connectionId und Pfade stammen aus einer vorherigen Antwort, nie raten. Freigegeben wird je Verbindung unter Einstellungen → Wolke („Über MCP abrufbar"); fehlt eine Verbindung, ist sie nicht freigegeben.`,
    actions: ['list_connections', 'list', 'find', 'read'],
    readOnly: true,
    openWorld: true,
  });
}
