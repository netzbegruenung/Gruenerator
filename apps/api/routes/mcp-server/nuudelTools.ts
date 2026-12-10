/**
 * nuudel-Umfragen über MCP, nur lesend: Ergebnis einer Umfrage, die der
 * Grünerator für die Person angelegt hat. Anlegen, Bearbeiten und Löschen
 * bleiben im Chat (mit Freigabe). Der Admin-Link ist eine Schreibberechtigung
 * und geht hier nie hinaus.
 */
import { makeNuudelReadTool, nuudelConfigured } from '../chat/agents/nuudelTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export const NUUDEL_MCP_TOOL = 'nuudel_umfrage_lesen';

export function registerNuudelTools(
  server: McpServer,
  opts: { userId: string; userLocale: Parameters<typeof makeMcpPersonalCtx>[1] }
): void {
  if (!nuudelConfigured()) return;
  const base = makeNuudelReadTool(makeMcpPersonalCtx(opts.userId, opts.userLocale));
  registerAiTool(
    server,
    NUUDEL_MCP_TOOL,
    {
      ...base,
      execute: async (args, options) => {
        const result = (await base.execute!(args, options)) as unknown;
        if (!result || typeof result !== 'object') return result as Record<string, unknown>;
        const { admin_link: _adminLink, ...rest } = result as Record<string, unknown>;
        return rest;
      },
    },
    {
      title: 'nuudel-Umfrage lesen',
      description:
        'Liest das Ergebnis einer nuudel-Umfrage (Terminfindung oder Auswahl), die der Grünerator für die Person angelegt hat: je Termin bzw. Option Ja-, Vorbehalt- und Nein-Stimmen und wer wie abgestimmt hat. Ohne umfrage die jüngste; die Antwort listet alle eigenen Umfragen. Fremde nuudel-Umfragen kann es nicht lesen. Hat die Person noch keine angelegt, steht in der Antwort, dass sie das im Grünerator-Chat tun kann („Lege eine nuudel-Umfrage an …“).',
      readOnly: true,
    }
  );
}
