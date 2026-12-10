/**
 * Antragsgrün über MCP.
 *
 * - `antragsgruen`, `antragsgruen_lesen`, `antragsgruen_auswerten` (Scope `search`,
 *   nur lesend): die Parteitagsdaten der GRÜNEN NRW. Die Chat-Werkzeuge prüfen
 *   die Locale selbst (`isIntentAllowedForLocale`); die Absage für de-AT kommt
 *   deshalb über `userLocale` im Kontext unverändert an.
 * - `antragsgruen_seite_lesen` (Scope `content:read`): Anträge einer eigenen Seite.
 * - `antragsgruen_seite_anlegen`, `antragsgruen_antrag_stellen`,
 *   `antragsgruen_tagesordnung` (Scope `content:write`): im Chat zeigen sie eine
 *   Karte, hier gilt das zweistufige `confirm=true`. Ausgeführt wird über
 *   `services/antragsgruen/hosting/orderRunner.ts`, denselben Weg wie nach dem
 *   Klick im Chat. Eine E-Mail-Adresse nehmen sie nie entgegen: eingeladen wird
 *   die Person selbst, mit der Adresse ihres Kontos.
 */
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { type UserLocale } from '../../agents/langgraph/ChatGraph/types.js';
import { Sentry } from '../../lib/sentry.js';
import {
  SUBDOMAIN_RE,
  isSubdomainAvailable,
} from '../../services/antragsgruen/hosting/createSite.js';
import {
  OrderFailed,
  runAgendaOrder,
  runMotionOrder,
  runSiteOrder,
} from '../../services/antragsgruen/hosting/orderRunner.js';
import { hostingConfigFromEnv } from '../../services/antragsgruen/hosting/session.js';
import {
  MAX_SITES_PER_USER,
  hostedSitesOf,
  sitesOrderedBy,
} from '../../services/antragsgruen/hosting/sites.js';
import { deliverableContactOf } from '../../services/user/accountContact.js';
import { FormClient } from '../../services/webForms/formClient.js';
import { createLogger } from '../../utils/logger.js';
import {
  AGENDA,
  MAX_MOTION_CHARS,
  agendaLine,
  makeAntragsgruenReadTool,
  pickSite,
  toAgenda,
} from '../chat/agents/antragsgruenSiteTools.js';
import {
  makeAntragsgruenAuswertenTool,
  makeAntragsgruenLesenTool,
  makeAntragsgruenTool,
} from '../chat/agents/antragsgruenTools.js';
import { createSourceRegistry } from '../chat/services/agenticLoop/sourceRegistry.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const log = createLogger('McpAntragsgruen');

export interface AntragsgruenMcpOptions {
  userId: string;
  userLocale: UserLocale;
  scopes: Set<string>;
}

type ReadFactory = (ctx: ReturnType<typeof makeMcpPersonalCtx>) => Tool;

/**
 * Die Factories zählen Aufrufe je Instanz (Deckel pro Chat-Zug). Ein MCP-Server
 * lebt länger als ein Zug, deshalb entsteht je Aufruf eine frische Instanz — mit
 * echtem Quellenregister, denn die Ergebnisse stehen im `sources`-Text.
 */
function freshPerCall(make: ReadFactory, userId: string, userLocale: UserLocale): Tool {
  const build = () =>
    make({ ...makeMcpPersonalCtx(userId, userLocale), sourceRegistry: createSourceRegistry() });
  const base = build();
  return {
    ...base,
    execute: async (args, options) => (await build().execute!(args, options)) as unknown,
  } as Tool;
}

const CONFIRM = z
  .boolean()
  .optional()
  .describe(
    'Erst false/weglassen: nennt, was passieren würde. Nur true, wenn die Person genau das ausdrücklich bestätigt hat.'
  );

const confirmNote = (what: string) =>
  `${what} Das ist eine Aktion auf antragsgruen.de, die nicht von selbst rückgängig wird. Frag die Person, ob sie das so will, und rufe das Werkzeug nur nach ihrem Ja erneut auf, mit confirm=true und denselben Angaben.`;

const UNEXPECTED =
  'Die Aktion bei Antragsgrün ist fehlgeschlagen. Es wurde nichts bestätigt; versuche es später noch einmal.';

async function runOrder<T>(name: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof OrderFailed) return { error: err.userText };
    log.error(`tool ${name} failed:`, err);
    Sentry.captureException(err, { tags: { mcp_tool: name } });
    return { error: UNEXPECTED };
  }
}

function makeSiteCreateTool(userId: string): Tool {
  return tool({
    description:
      'Legt eine eigene Antragsgrün-Seite auf antragsgruen.de an (Parteitag, Kreismitgliederversammlung …). Die Person wird mit der E-Mail-Adresse ihres Grünerator-Kontos als Seiten-Admin eingetragen; Antragsgrün schickt ihr die Zugangsdaten. Eine E-Mail-Adresse kann nicht angegeben werden. Frag vorher nach Titel, Gliederung und Adresse. Die Adresse (subdomain) ist klein geschrieben, 3–40 Zeichen, nur a–z, 0–9 und Bindestrich, Umlaute umschreiben. Ohne confirm=true passiert nichts, das Werkzeug nennt nur, was angelegt würde.',
    inputSchema: z.object({
      title: z.string().min(3).max(120).describe('Titel der Versammlung, z. B. „KMV Köln 2027"'),
      organization: z.string().min(2).max(120).describe('Gliederung, z. B. „GRÜNE KV Köln"'),
      subdomain: z.string().describe('Adresse: <subdomain>.antragsgruen.de'),
      tagesordnung: AGENDA.optional().describe(
        'Optional: die Tagesordnung, wenn sie schon feststeht'
      ),
      confirm: CONFIRM,
    }),
    execute: async ({ confirm, ...args }) => {
      const subdomain = args.subdomain.trim().toLowerCase();
      if (!SUBDOMAIN_RE.test(subdomain)) {
        return {
          error: `„${args.subdomain}" geht nicht als Adresse: 3–40 Zeichen, nur a–z, 0–9 und Bindestrich, vorne kein Bindestrich.`,
        };
      }
      const config = hostingConfigFromEnv();
      if (!config)
        return { error: 'Das Anlegen von Antragsgrün-Seiten ist hier nicht eingerichtet.' };
      if ((await sitesOrderedBy(userId)) >= MAX_SITES_PER_USER) {
        return {
          error: `Die Person hat schon ${MAX_SITES_PER_USER} Antragsgrün-Seiten über den Grünerator angelegt; mehr gehen nicht.`,
        };
      }
      const inviteeEmail = (await deliverableContactOf(userId))?.email ?? null;
      if (!inviteeEmail) {
        return {
          error:
            'Das Konto der Person hat keine gültige E-Mail-Adresse, an die Antragsgrün einladen könnte.',
        };
      }
      const host = new URL(config.baseUrl).host;
      let available: boolean;
      try {
        available = await isSubdomainAvailable(new FormClient(), config, subdomain);
      } catch (err) {
        log.warn(`check-subdomain failed: ${err instanceof Error ? err.message : String(err)}`);
        return {
          error: 'antragsgruen.de ist gerade nicht erreichbar. Später noch einmal versuchen.',
        };
      }
      if (!available) {
        return {
          error: `Die Adresse „${subdomain}.${host}" ist schon vergeben. Schlage eine andere vor.`,
        };
      }

      const agenda = args.tagesordnung ? toAgenda(args.tagesordnung) : null;
      if (confirm !== true) {
        return {
          needsConfirmation: true,
          note: confirmNote(
            `Angelegt würde die Antragsgrün-Seite „${args.title.trim()}" (${args.organization.trim()}) unter ${subdomain}.${host}. Antragsgrün schickt Login und Passwort an ${inviteeEmail}, die Adresse des Grünerator-Kontos.${agenda ? ` Mit Tagesordnung: ${agendaLine(agenda)}.` : ''}`
          ),
        };
      }
      return runOrder('antragsgruen_seite_anlegen', () =>
        runSiteOrder(userId, {
          title: args.title.trim(),
          organization: args.organization.trim(),
          subdomain,
          agenda,
        }).then((done) => ({
          ok: true as const,
          note: done.message,
          ...(done.url ? { url: done.url } : {}),
        }))
      );
    },
  });
}

function makeMotionTool(userId: string): Tool {
  return tool({
    description:
      'Reicht einen Antrag auf einer eigenen Antragsgrün-Seite der Person ein (über den Grünerator angelegt oder in den Einstellungen verbunden). Die Person steht als Antragsteller*in drin; der Antrag ist danach „Eingereicht (ungeprüft)" und wird erst nach Freischaltung durch die Admins öffentlich. Nur nutzen, wenn die Person ausdrücklich will, dass der Antrag eingereicht wird. Auf fremden Antragsgrün-Seiten (z. B. der LDK) geht das nicht. Ohne confirm=true passiert nichts.',
    inputSchema: z.object({
      seite: z
        .string()
        .optional()
        .describe('Adresse (Subdomain) der Seite; weglassen, wenn die Person nur eine hat'),
      titel: z.string().min(3).max(300),
      antragstext: z.string().min(20).describe('Antragstext als Markdown, ohne Titel'),
      begruendung: z.string().optional().describe('Begründung als Markdown'),
      organisation: z
        .string()
        .optional()
        .describe(
          'Nur wenn eine Gliederung statt der Person den Antrag stellt, z. B. „GRÜNE OV Ehrenfeld"'
        ),
      top: z
        .string()
        .optional()
        .describe('Tagesordnungspunkt — Code („3") oder Titel; ohne Tagesordnung weglassen'),
      confirm: CONFIRM,
    }),
    execute: async ({ confirm, ...args }) => {
      const picked = pickSite(await hostedSitesOf(userId), args.seite);
      if ('error' in picked) return picked;
      const { site } = picked;
      const text = args.antragstext.trim();
      const reason = args.begruendung?.trim() || null;
      if (text.length + (reason?.length ?? 0) > MAX_MOTION_CHARS) {
        return {
          error: `Antrag und Begründung sind zusammen länger als ${MAX_MOTION_CHARS} Zeichen.`,
        };
      }
      const organization = args.organisation?.trim() || null;
      const agendaItem = args.top?.trim() || null;
      if (confirm !== true) {
        return {
          needsConfirmation: true,
          note: confirmNote(
            `Eingereicht würde der Antrag „${args.titel.trim()}" auf der Seite „${site.title}" (${site.subdomain}), ${organization ? `als Antrag von „${organization}"` : 'mit der Person als Antragsteller*in'}${agendaItem ? `, unter TOP „${agendaItem}"` : ''}. Er ist danach „Eingereicht (ungeprüft)".`
          ),
        };
      }
      return runOrder('antragsgruen_antrag_stellen', () =>
        runMotionOrder(userId, {
          subdomain: site.subdomain,
          title: args.titel.trim(),
          text,
          reason,
          organization,
          agendaItem,
        }).then((done) => ({
          ok: true as const,
          note: done.message,
          ...(done.url ? { url: done.url } : {}),
        }))
      );
    },
  });
}

function makeAgendaTool(userId: string): Tool {
  return tool({
    description:
      'Setzt die Tagesordnung einer eigenen Antragsgrün-Seite der Person und ersetzt dabei die GANZE bisherige Tagesordnung durch „punkte" (Punkte mit gleichem Code oder Titel behalten ihre Anträge, fehlende werden gelöscht). Wer nur einen Punkt ändern will, übergibt die vollständige neue Liste. Ohne confirm=true passiert nichts.',
    inputSchema: z.object({
      seite: z
        .string()
        .optional()
        .describe('Adresse (Subdomain); weglassen, wenn die Person nur eine Seite hat'),
      punkte: AGENDA,
      confirm: CONFIRM,
    }),
    execute: async ({ confirm, ...args }) => {
      const picked = pickSite(await hostedSitesOf(userId), args.seite);
      if ('error' in picked) return picked;
      const { site } = picked;
      const entries = toAgenda(args.punkte);
      if (confirm !== true) {
        return {
          needsConfirmation: true,
          note: confirmNote(
            `Die gesamte Tagesordnung der Seite „${site.title}" (${site.subdomain}) würde durch diese ${entries.length} Punkte ersetzt: ${agendaLine(entries)}. Punkte, die hier fehlen, werden gelöscht.`
          ),
        };
      }
      return runOrder('antragsgruen_tagesordnung', () =>
        runAgendaOrder(userId, site.subdomain, entries).then((done) => ({
          ok: true as const,
          note: done.message,
        }))
      );
    },
  });
}

export function registerAntragsgruenTools(server: McpServer, opts: AntragsgruenMcpOptions): void {
  const { userId, userLocale, scopes } = opts;

  if (scopes.has('search')) {
    registerAiTool(server, 'antragsgruen', freshPerCall(makeAntragsgruenTool, userId, userLocale), {
      title: 'Antragsgrün NRW durchsuchen',
      readOnly: true,
    });
    registerAiTool(
      server,
      'antragsgruen_lesen',
      freshPerCall(makeAntragsgruenLesenTool, userId, userLocale),
      { title: 'Antragsgrün NRW lesen', readOnly: true }
    );
    registerAiTool(
      server,
      'antragsgruen_auswerten',
      freshPerCall(makeAntragsgruenAuswertenTool, userId, userLocale),
      { title: 'Antragsgrün NRW auswerten', readOnly: true }
    );
  }

  if (hostingConfigFromEnv() === null) return;

  if (scopes.has('content:read')) {
    registerAiTool(
      server,
      'antragsgruen_seite_lesen',
      makeAntragsgruenReadTool(makeMcpPersonalCtx(userId, userLocale)),
      { title: 'Eigene Antragsgrün-Seite lesen', readOnly: true }
    );
  }

  if (scopes.has('content:write')) {
    registerAiTool(server, 'antragsgruen_seite_anlegen', makeSiteCreateTool(userId), {
      title: 'Antragsgrün-Seite anlegen',
      openWorld: true,
    });
    registerAiTool(server, 'antragsgruen_antrag_stellen', makeMotionTool(userId), {
      title: 'Antrag bei Antragsgrün einreichen',
      openWorld: true,
    });
    registerAiTool(server, 'antragsgruen_tagesordnung', makeAgendaTool(userId), {
      title: 'Tagesordnung bei Antragsgrün setzen',
      openWorld: true,
    });
  }
}
