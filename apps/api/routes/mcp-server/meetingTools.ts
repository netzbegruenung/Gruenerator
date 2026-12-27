/**
 * Kalender und Meetings über MCP: dieselben Werkzeuge wie im Chat,
 * registriert nur für Konten, die Meetings nutzen dürfen. Termine aus Google und
 * Outlook gehen nie über MCP hinaus (`external: false`). Die schreibenden
 * verlangen `confirm=true`; bei Terminen gehört dazu der `stand` der Rückfrage.
 */
import { z } from 'zod';

import {
  makeAppointmentTools,
  previewAppointment,
  type AppointmentToolName,
} from '../chat/agents/appointmentTools.js';
import { describeMeetingWrite, makeMeetingTools } from '../chat/agents/meetingTools.js';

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
    /** Teilen und ein Termin in einem Projekt brauchen zusätzlich `groups:write`. */
    share: boolean;
  }
): void {
  const ctx = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  // Ohne Leserecht nennt keine Antwort einen Meeting-Titel.
  const titles = opts.read;
  const tools = makeMeetingTools(ctx, { external: false, titles });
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
  const asking = (
    name: 'meeting_aufgaben_uebernehmen' | 'meeting_teilen',
    title: string,
    destructive: boolean
  ) =>
    registerAiTool(
      server,
      name,
      confirmed(tools[name], (args) => describeMeetingWrite(ctx, name, args, { titles })),
      {
        title,
        description: confirmDescription(tools[name]),
        extraShape: CONFIRM_SHAPE,
        destructive,
      }
    );
  asking('meeting_aufgaben_uebernehmen', 'Aufgaben aus einem Meeting übernehmen', false);
  if (opts.share) asking('meeting_teilen', 'Meeting teilen', true);

  const appointments = makeAppointmentTools(ctx);
  const appointment = (name: AppointmentToolName, title: string, destructive: boolean) => {
    const refused = (args: Record<string, unknown>) =>
      !opts.share && !!args.projekt
        ? { error: 'Termine in ein Projekt zu legen braucht die Berechtigung „groups:write".' }
        : null;
    const gated = confirmed(appointments[name], async (args) => {
      const asked = await previewAppointment(ctx, name, args);
      if ('error' in asked) return asked;
      const { vorschau: _, ...again } = asked.args;
      return { question: asked.question, args: again };
    });
    registerAiTool(
      server,
      name,
      {
        ...gated,
        // Ohne den `stand` der Rückfrage gilt kein Ja: es wird zuerst gefragt.
        execute: async (args: Record<string, unknown>, options) =>
          refused(args) ??
          ((await gated.execute!(
            (typeof args.stand === 'string' ? args : { ...args, confirm: false }) as never,
            options
          )) as Record<string, unknown>),
      },
      {
        title,
        description: confirmDescription(appointments[name]),
        extraShape: {
          ...CONFIRM_SHAPE,
          stand: z.string().optional().describe('Unverändert aus der Rückfrage'),
        },
        destructive,
      }
    );
  };
  appointment('termin_anlegen', 'Termin anlegen', false);
  // Ohne Leserecht nennte die Rückfrage, was die Person nicht freigegeben hat.
  if (!opts.read) return;
  appointment('termin_bearbeiten', 'Termin ändern', true);
  appointment('termin_loeschen', 'Termin löschen', true);
}
