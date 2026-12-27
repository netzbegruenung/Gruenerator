/**
 * Kalender und Meetings über MCP: dieselben Werkzeuge wie im Chat,
 * registriert nur, was dem Konto freigeschaltet ist (`calendar`, `meetings`). Termine aus Google und
 * Outlook gehen nie über MCP hinaus (`external: false`). Die schreibenden
 * verlangen `confirm=true`; bei Terminen gehört dazu der `stand` der Rückfrage.
 */
import { z } from 'zod';

import {
  APPOINTMENT_DATA_NOTE,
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
    calendar: boolean;
    meetings: boolean;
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
  if (opts.read && opts.calendar) {
    registerAiTool(server, 'kalender_lesen', tools.kalender_lesen, {
      title: 'Kalender lesen',
      readOnly: true,
    });
  }
  if (opts.read && opts.meetings) {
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
  if (opts.meetings) {
    asking('meeting_aufgaben_uebernehmen', 'Aufgaben aus einem Meeting übernehmen', false);
    if (opts.share) asking('meeting_teilen', 'Meeting teilen', true);
  }
  if (!opts.calendar) return;

  // Wo ein Termin liegt, prüft das Werkzeug selbst: erst er sagt, ob ein Projekt betroffen ist.
  const access = { groups: opts.share, names: opts.read };
  const appointments = makeAppointmentTools(ctx, access);
  const appointment = (name: AppointmentToolName, title: string, destructive: boolean) => {
    const gated = confirmed(appointments[name], async (args) => {
      const asked = await previewAppointment(ctx, name, args, access);
      if ('error' in asked) return asked;
      const { vorschau: _, ...again } = asked.args;
      // Titel, Ort und Notiz in der Frage sind wie beim Lesen fremder Inhalt.
      return { question: `${asked.question}\n(${APPOINTMENT_DATA_NOTE})`, args: again };
    });
    registerAiTool(
      server,
      name,
      {
        ...gated,
        // Ohne den `stand` der Rückfrage gilt kein Ja: es wird zuerst gefragt.
        execute: async (args: Record<string, unknown>, options) =>
          (await gated.execute!(
            (typeof args.stand === 'string' ? args : { ...args, confirm: false }) as never,
            options
          )) as Record<string, unknown>,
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
