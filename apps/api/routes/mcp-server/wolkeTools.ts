/**
 * `wolke_dateien` — die Wolke-Ordner der Person für MCP-Clients, lesend;
 * `wolke_dateien_write` — ablegen und umsortieren, nur wo die Person es erlaubt.
 *
 * Dasselbe Werkzeug wie `cloud_files` im Chat, mit zwei Schranken:
 * - Sichtbar ist nur eine EIGENE Wolke-Verbindung, an der die Person unter
 *   Einstellungen → Wolke „Über MCP abrufbar" eingeschaltet hat
 *   (`mcp_enabled`, Standard aus). Über ein Projekt geteilte Verbindungen,
 *   OneDrive und Google Drive bleiben draußen: ein MCP-Client trägt den Inhalt
 *   zu einem fremden Anbieter, das entscheidet nur, wem die Ablage gehört.
 * - Lesen: `list_connections`, `list`, `tree`, `find`, `read` — Verbinden und
 *   Link-Prüfung bleiben in den Einstellungen.
 * - Schreiben: ein eigenes Werkzeug, das nur Verbindungen sieht, an denen
 *   zusätzlich „Grünerator darf hier ablegen und umsortieren" an ist
 *   (`write_enabled`). Umbenennen, Verschieben und Aufräumen verlangen den
 *   `confirm=true`-Zweischritt.
 */
import { z } from 'zod';

import { nextcloudShareProvider } from '../../services/files/index.js';
import { getInternalSkillPrompt } from '../../services/skills/internalPrompts.js';
import { NextcloudShareManager } from '../../utils/integrations/nextcloud/shareManager.js';
import { makeCloudFilesTool } from '../chat/agents/cloudFileTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { UserLocale } from '../../agents/langgraph/ChatGraph/types.js';
import type { CloudRoot } from '../../services/files/index.js';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Tool } from 'ai';

export const WOLKE_MCP_TOOL = 'wolke_dateien';
export const WOLKE_MCP_WRITE_TOOL = 'wolke_dateien_write';

async function ownMcpRoots(
  userId: string,
  allow: (l: { mcp_enabled: boolean; write_enabled: boolean; is_active: boolean }) => boolean
): Promise<CloudRoot[]> {
  const [links, roots] = await Promise.all([
    NextcloudShareManager.getShareLinks(userId),
    nextcloudShareProvider.listRoots(userId),
  ]);
  const allowed = new Set(links.filter(allow).map((l) => l.id));
  return roots.filter((r) => r.origin === 'own' && allowed.has(r.connectionId));
}

/** Die eigenen, aktiven Wolke-Verbindungen mit MCP-Freigabe. */
export function listMcpWolkeRoots(userId: string): Promise<CloudRoot[]> {
  return ownMcpRoots(userId, (l) => l.mcp_enabled && l.is_active);
}

/** Dazu noch mit eingeschaltetem Ablegen — nur die sieht das Schreibwerkzeug. */
export function listMcpWolkeWriteRoots(userId: string): Promise<CloudRoot[]> {
  return ownMcpRoots(userId, (l) => l.mcp_enabled && l.write_enabled && l.is_active);
}

const NO_MCP_WRITE_CONNECTION =
  'Keine Wolke-Verbindung erlaubt über MCP das Ablegen. Die Person schaltet unter Einstellungen → Wolke an einer eigenen Verbindung „Über MCP abrufbar" und „Grünerator darf hier ablegen und umsortieren" ein; der Ordner muss in Nextcloud mit „Bearbeiten erlauben" geteilt sein — sag ihr das.';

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
  if (action === 'tree' && typeof r.outline === 'string') {
    return [`# ${String(r.connection)} / ${String(r.path)}`, r.outline].join('\n\n');
  }
  if (action === 'search' && Array.isArray(r.terms)) {
    return [
      `# Suche „${(r.terms as string[]).join(' ')}" in ${String(r.connection)} / ${String(r.path)}`,
      `${String(r.hitCount)} Treffer in ${String(r.searchedFiles)} durchsuchten Dateien.`,
      typeof r.sources === 'string' ? r.sources : '',
      typeof r.note === 'string' ? `_${r.note}_` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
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
  opts: { userId: string; userLocale: UserLocale; write: boolean }
): void {
  const base = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  const ctx = {
    ...base,
    sourceRegistry: {
      ...base.sourceRegistry,
      register: (results: Array<{ content: string }>) => results.map((r) => r.content).join('\n\n'),
    },
  };
  const chatTool = makeCloudFilesTool({ ...ctx, listRoots: listMcpWolkeRoots });
  const tool: Tool = {
    ...chatTool,
    execute: async (args: Record<string, unknown>, options) =>
      renderResult(args.action, await chatTool.execute!(args, options)),
  };

  registerAiTool(server, WOLKE_MCP_TOOL, tool, {
    title: 'Wolke-Ordner lesen',
    description: `Die Nextcloud-Ordner (Grüne Wolke oder jede andere Nextcloud), die die Person für MCP freigegeben hat, lesend: freigegebene Verbindungen auflisten (list_connections, mit den Notebooks, an denen Ordner hängen), Ordnerinhalt ansehen (list, mit recursive auch Unterordner), die Ordnerstruktur auf einen Blick (tree — nur Ordner mit Dateianzahl), Dateien über Namen oder Endung finden (find, mit path ab einem Unterordner), Stichwörter im Inhalt der Dateien suchen (search mit query — liest bis zu 50 Dateien ohne Texterkennung und liefert Fundstellen, Scans nicht) und den Text einer Datei lesen (read). connectionId und Pfade stammen aus einer vorherigen Antwort, nie raten. Freigegeben wird je Verbindung unter Einstellungen → Wolke („Über MCP abrufbar"); fehlt eine Verbindung, ist sie nicht freigegeben. Ablegen und umsortieren geht mit ${WOLKE_MCP_WRITE_TOOL}; wie man eine Ablage ordnet, steht in gruenerator://wolke.`,
    actions: ['list_connections', 'list', 'tree', 'find', 'search', 'read'],
    readOnly: true,
    openWorld: true,
  });

  if (!opts.write) return;
  const writeChatTool = makeCloudFilesTool({ ...ctx, listRoots: listMcpWolkeWriteRoots });
  const writeTool: Tool = {
    ...writeChatTool,
    // Ohne erlaubte Verbindung nennt die Antwort beide Schalter, nicht den
    // Chat-Weg „add_connection", den es über MCP nicht gibt.
    execute: async (args: Record<string, unknown>, options) => {
      if ((await listMcpWolkeWriteRoots(opts.userId)).length === 0) {
        return { error: NO_MCP_WRITE_CONNECTION };
      }
      return (await writeChatTool.execute!(args, options)) as unknown;
    },
  };
  registerAiTool(server, WOLKE_MCP_WRITE_TOOL, writeTool, {
    title: 'In Wolke-Ordnern ablegen und umsortieren',
    description: `Legt in den Nextcloud-Ordnern der Person ab und räumt sie auf — nur in Verbindungen, an denen sie unter Einstellungen → Wolke „Über MCP abrufbar" UND „Grünerator darf hier ablegen und umsortieren" eingeschaltet hat. Ordner anlegen, auch verschachtelt (create_folder mit path), Text als Datei ablegen (save mit path = Zielordner, name, content), ein Grünerator-Dokument oder Sharepic ablegen (save_artifact mit artifactKind + artifactId aus read_artifact/documents/media; Dokument → .docx, Sharepic → PNG). Umbenennen (rename mit path + newName), verschieben (move mit path + targetPath) und mehrere Schritte auf einmal (reorganize mit operations, höchstens 50; erst Ordner anlegen, dann verschieben) verlangen das zweistufige Protokoll: erster Aufruf ohne confirm liefert die Rückfrage mit allen Schritten, erst nach Zustimmung der Person mit confirm=true erneut aufrufen. Vorher mit ${WOLKE_MCP_TOOL} action="tree" die Struktur ansehen. Belegte Namen werden nie überschrieben (eine Datei bekommt „ (2)"), gelöscht wird nichts. Vorgehen: gruenerator://wolke bzw. Prompt wolke-ablage.`,
    actions: ['create_folder', 'save', 'save_artifact', 'rename', 'move', 'reorganize'],
    extraShape: {
      confirm: z
        .boolean()
        .optional()
        .describe('Bei rename/move/reorganize: erst nach Zustimmung der Person true setzen'),
    },
    destructive: true,
    openWorld: true,
  });
}

export const WOLKE_METHOD_URI = 'gruenerator://wolke';

/** Ohne Checkout des internen Repos: das Nötigste, damit die Resource nie leer ist. */
const WOLKE_METHOD_FALLBACK = `Erst ansehen: ${WOLKE_MCP_TOOL} action="list_connections", dann action="tree". Schreiben nur in Verbindungen, die ${WOLKE_MCP_WRITE_TOOL} sieht. Neues (create_folder, save, save_artifact) direkt; Umbenennen, Verschieben und Aufräumen als EIN reorganize, erst nach Zustimmung der Person mit confirm=true. Nie löschen, nie überschreiben.`;

/**
 * Das Rezept `@wolke-ablage` für MCP-Clients. Sein Text spricht vom
 * Chat-Werkzeug `cloud_files` und von einer Bestätigungskarte; die Zuordnung
 * davor übersetzt beides, statt den Text umzuschreiben.
 */
export function buildWolkeMethodDocument(): string {
  const body = getInternalSkillPrompt('wolke-ablage') ?? WOLKE_METHOD_FALLBACK;
  return [
    '# Wolke-Ablage',
    `Über MCP heißt \`cloud_files\` so: Lesen (list_connections, list, tree, find, read) → \`${WOLKE_MCP_TOOL}\`; Schreiben (create_folder, save, save_artifact, rename, move, reorganize) → \`${WOLKE_MCP_WRITE_TOOL}\`. Wo der Text von einer Bestätigungskarte spricht, gilt das zweistufige Protokoll: erst ohne confirm aufrufen, die Person fragen, dann mit confirm=true.`,
    body,
  ].join('\n\n');
}

/** Prompt und Resource — scope-unabhängig wie die übrige Methode. */
export function registerWolkeMethod(server: McpServer): void {
  server.registerPrompt(
    'wolke-ablage',
    {
      title: 'Wolke-Ordner ordnen und befüllen',
      description:
        'Struktur eines verbundenen Nextcloud-Ordners lesen, einen Aufräum-Vorschlag machen und ihn nach Zustimmung umsetzen, oder Inhalte dort ablegen.',
      argsSchema: { auftrag: z.string().describe('Was in der Wolke passieren soll') },
    },
    ({ auftrag }) => ({
      description: 'Wolke-Ablage',
      messages: [
        {
          role: 'user' as const,
          content: { type: 'text' as const, text: buildWolkeMethodDocument() },
        },
        { role: 'user' as const, content: { type: 'text' as const, text: auftrag } },
      ],
    })
  );
  server.registerResource(
    'wolke',
    WOLKE_METHOD_URI,
    {
      title: 'Methode: Wolke-Ordner ordnen und befüllen',
      description: 'Wie der Grünerator Nextcloud-Ordner liest, aufräumt und befüllt.',
      mimeType: 'text/markdown',
    },
    () => ({
      contents: [
        { uri: WOLKE_METHOD_URI, mimeType: 'text/markdown', text: buildWolkeMethodDocument() },
      ],
    })
  );
}
