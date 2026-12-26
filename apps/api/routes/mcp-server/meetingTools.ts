/**
 * Kalender und Meetings über MCP: dieselben vier Werkzeuge wie im Chat,
 * registriert nur für Konten, die Meetings nutzen dürfen. Termine aus Google und
 * Outlook gehen nie über MCP hinaus (`external: false`). Die beiden schreibenden
 * verlangen `confirm=true`.
 */
import { makeMeetingTools } from '../chat/agents/meetingTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';
import { CONFIRM_SHAPE, confirmDescription, confirmed } from './confirmStep.js';

import type { McpServer } from '@modelcontextprotocol/server';

export function registerMeetingTools(
  server: McpServer,
  opts: {
    userId: string;
    userLocale: Parameters<typeof makeMcpPersonalCtx>[1];
    read: boolean;
    write: boolean;
    /** Teilen gibt anderen Zugriff und braucht zusätzlich `groups:write`. */
    share: boolean;
  }
): void {
  const tools = makeMeetingTools(makeMcpPersonalCtx(opts.userId, opts.userLocale), {
    external: false,
  });
  if (opts.read) {
    registerAiTool(server, 'kalender_lesen', tools.kalender_lesen, {
      title: 'Kalender lesen',
      readOnly: true,
    });
    registerAiTool(server, 'meetings_lesen', tools.meetings_lesen, {
      title: 'Meetings lesen',
      readOnly: true,
    });
  }
  if (!opts.write) return;
  const asking = (name: keyof typeof tools, title: string, question: string) =>
    registerAiTool(server, name, confirmed(tools[name], question), {
      title,
      description: confirmDescription(tools[name]),
      extraShape: CONFIRM_SHAPE,
    });
  asking(
    'meeting_aufgaben_uebernehmen',
    'Aufgaben aus einem Meeting übernehmen',
    'Die Aufgaben des Meetings werden als Karten auf dem Board angelegt.'
  );
  if (opts.share) {
    asking(
      'meeting_teilen',
      'Meeting teilen',
      'Die Person oder alle Mitglieder des Projekts sehen danach Zusammenfassung, Aufgaben und Transkript.'
    );
  }
}
