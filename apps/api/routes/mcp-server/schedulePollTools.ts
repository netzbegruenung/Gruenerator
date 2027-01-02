/**
 * Terminumfragen über MCP: dieselben sieben Werkzeuge wie im Chat. Registriert
 * nur für Konten, die Terminumfragen anlegen dürfen. MCP hat kein
 * Freigabe-Gate, deshalb verlangen die Werkzeuge, die im Chat fragen, hier
 * `confirm=true`.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';

import { CARD_NOTE, makeSchedulePollTools } from '../chat/agents/schedulePollTools.js';
import { INTERNAL_APPROVAL_REQUIRED_TOOLS } from '../chat/services/agenticLoop/approvalPolicy.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';
import { CONFIRM_SHAPE, confirmDescription, confirmed } from './confirmStep.js';

import type { McpServer } from '@modelcontextprotocol/server';

type PollToolName = keyof ReturnType<typeof makeSchedulePollTools>;

const TITLES: Record<PollToolName, string> = {
  terminumfragen_lesen: `${SCHEDULE_POLL_COPY.plural} lesen`,
  terminumfrage_anlegen: `${SCHEDULE_POLL_COPY.name} anlegen`,
  terminumfrage_bearbeiten: `${SCHEDULE_POLL_COPY.name} bearbeiten`,
  terminumfrage_antworten: `${SCHEDULE_POLL_COPY.name} beantworten`,
  terminumfrage_teilen: `${SCHEDULE_POLL_COPY.name} teilen`,
  terminumfrage_festlegen: 'Termin festlegen',
  terminumfrage_loeschen: `${SCHEDULE_POLL_COPY.name} löschen`,
};

/** Was ohne `confirm=true` zurückkommt, statt dass etwas passiert. */
const QUESTIONS: Partial<Record<PollToolName, string>> = {
  terminumfrage_antworten:
    'Die Antwort steht im Namen der Person in der Umfrage; mit zurueckziehen wird sie entfernt.',
  terminumfrage_teilen:
    'Mit projekt werden alle Mitglieder des Projekts benachrichtigt, mit ohne_konto können alle mit dem Link antworten.',
  terminumfrage_festlegen:
    'Beim Festlegen werden alle mit Konto, die geantwortet haben, benachrichtigt, und die Umfrage nimmt keine Antworten mehr an; mit wieder_oeffnen wird das ohne Nachricht zurückgenommen.',
  terminumfrage_loeschen:
    'Die ganze Umfrage kommt in den Papierkorb; mit termine sind die Antworten auf diese Termine endgültig weg.',
};

export function registerSchedulePollTools(
  server: McpServer,
  opts: {
    userId: string;
    userLocale: Parameters<typeof makeMcpPersonalCtx>[1];
    read: boolean;
    write: boolean;
    /** Teilen schreibt in ein Projekt und braucht dafür `groups:write`. */
    share: boolean;
  }
): void {
  const tools = makeSchedulePollTools(makeMcpPersonalCtx(opts.userId, opts.userLocale));
  for (const name of Object.keys(tools) as PollToolName[]) {
    const readOnly = name === 'terminumfragen_lesen';
    if (readOnly ? !opts.read : !opts.write) continue;
    if (name === 'terminumfrage_teilen' && !opts.share) continue;
    const base = tools[name];
    if (!INTERNAL_APPROVAL_REQUIRED_TOOLS.has(name)) {
      registerAiTool(server, name, base, {
        title: TITLES[name],
        description: String(base.description).replace(CARD_NOTE, '').trimEnd(),
        readOnly,
        destructive: name !== 'terminumfrage_anlegen',
      });
      continue;
    }
    registerAiTool(server, name, confirmed(base, QUESTIONS[name] ?? ''), {
      title: TITLES[name],
      description: confirmDescription(base),
      extraShape: CONFIRM_SHAPE,
    });
  }
}
