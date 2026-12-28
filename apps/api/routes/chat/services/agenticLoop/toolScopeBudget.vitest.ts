/**
 * Der Deckel, den `toolScope.ts` hält — an den ECHTEN Werkzeugen gemessen, nicht
 * an einer Attrappe.
 *
 * Zwei Dinge, die ohne diesen Wächter still verrotten:
 *
 * 1. **Die Gruppe verliert ein Werkzeug.** `DEFERRABLE_GROUPS` nennt Namen als
 *    Strings; wird eines umbenannt oder entfernt, stellt der Umfang es
 *    kommentarlos nicht mehr zurück und der Katalog wächst zurück auf den alten
 *    Stand — ohne dass irgendetwas rot wird.
 * 2. **Ein neues Werkzeug frisst die Ersparnis auf.** Der Katalog kostete am
 *    25.08.2026 gemessene 6.777 `prompt_tokens` (Mistral Medium 3.5, Turn
 *    "Was steht im Wahlprogramm zu Windkraft?"). Jedes neu montierte Werkzeug
 *    zahlt auf JEDEN werkzeugtragenden Aufruf ein. Der Deckel unten macht das
 *    zu einer Entscheidung im Diff statt zu einer Rechnung am Monatsende.
 *
 * Gemessen wird über `asSchema` — derselbe Weg, den das AI SDK vor dem Request
 * geht, also Name, Beschreibung und JSON-Schema. Die Zahl hier ist eine
 * Schätzung (Zeichen / 3,5); sie lag gegen die echten `prompt_tokens` 4 % zu
 * niedrig. Der Deckel ist entsprechend grosszügig gesetzt — er soll einen
 * Zuwachs fangen, nicht eine Umformulierung.
 */
import { asSchema } from '@ai-sdk/provider-utils';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';

import { env } from '../../../../config/env.js';
import { buildChatToolCatalog } from '../../agents/toolCatalog.js';
import { createSourceRegistry } from './sourceRegistry.js';
import { createToolScope, DEFERRABLE_GROUPS } from './toolScope.js';

import type { AgentConfig } from '../../agents/types.js';
import type { SSEWriter } from '../sseHelpers.js';
import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { ToolSet } from 'ai';

/** Nichts davon wird aufgerufen — die Werkzeuge werden gebaut, nicht ausgeführt. */
const sse = new Proxy({}, { get: () => () => undefined }) as unknown as SSEWriter;
const agentConfig = { identifier: 'gruenerator-universal' } as unknown as AgentConfig;

const RECHERCHE_TURN = 'Was steht im Wahlprogramm zu Windkraft?';

// `website_erkunden` wird nur montiert, wo der Browser-Dienst läuft. Hier
// gesetzt, damit die `website`-Gruppe mitgemessen wird wie in Produktion.
const browserAgentUrl = env.BROWSER_AGENT_URL;
const browserAgentTokenSecret = env.BROWSER_AGENT_TOKEN_SECRET;
// Ebenso `antragsgruen_seite_anlegen`: nur mit Zugangsdaten des Grünerator-Kontos.
const agBotEmail = env.ANTRAGSGRUEN_BOT_EMAIL;
const agBotPassword = env.ANTRAGSGRUEN_BOT_PASSWORD;
beforeAll(() => {
  env.BROWSER_AGENT_URL = 'http://browser-agent.test';
  env.BROWSER_AGENT_TOKEN_SECRET = 'token-secret-for-the-budget-test';
  env.ANTRAGSGRUEN_BOT_EMAIL = 'bot@antragsgruen.test';
  env.ANTRAGSGRUEN_BOT_PASSWORD = 'password-for-the-budget-test';
});
afterAll(() => {
  env.BROWSER_AGENT_URL = browserAgentUrl;
  env.BROWSER_AGENT_TOKEN_SECRET = browserAgentTokenSecret;
  env.ANTRAGSGRUEN_BOT_EMAIL = agBotEmail;
  env.ANTRAGSGRUEN_BOT_PASSWORD = agBotPassword;
});

function buildFor(
  userText: string,
  {
    sitesEntitled = false,
    schedulePollsEntitled = false,
    calendarEntitled = false,
    meetingsEntitled = false,
    siteCreate = false,
  } = {}
): ToolSet {
  const state = {
    userLocale: 'de-DE',
    intent: 'agentic',
    messages: [],
    lastUserTextNoMentions: userText,
    // Die Sites-Gruppe montiert nur mit Freischaltung (wenige Konten). Die Budgets messen
    // ein gewöhnliches Konto; Vollständigkeit und Lader-Deckel laufen mit Freischaltung.
    sitesEntitled,
    // Die `chatbot_*`-Werkzeuge der Gruppe kommen mit der Chatbot-Freischaltung dazu.
    chatbotsEntitled: sitesEntitled,
    schedulePollsEntitled,
    calendarEntitled,
    meetingsEntitled,
    // `site_skizze` gibt es nur im Website-Creator.
    siteCreate,
  } as unknown as ChatGraphState;
  const { tools } = buildChatToolCatalog({
    agentConfig,
    sourceRegistry: createSourceRegistry(),
    loop: { sse, state, req: {} as never, threadId: 't1' },
  });
  return tools;
}

/** Was der Provider für diese Werkzeuge zu lesen bekommt, in Tokens. */
function tokensOf(tools: ToolSet, names: readonly string[]): number {
  let chars = 0;
  for (const name of names) {
    const def = tools[name] as { description?: string; inputSchema?: unknown } | undefined;
    if (!def) continue;
    let schema = '';
    try {
      schema = JSON.stringify(asSchema(def.inputSchema as never).jsonSchema);
    } catch {
      schema = '';
    }
    // 60 Zeichen für den JSON-Umschlag der Funktionsdefinition.
    chars += name.length + (def.description ?? '').length + schema.length + 60;
  }
  return Math.round(chars / 3.5);
}

describe('Werkzeugkatalog — Budget je Aufruf', () => {
  it('montiert jedes Werkzeug, das die zurückgestellte Gruppe nennt', () => {
    const all = {
      sitesEntitled: true,
      schedulePollsEntitled: true,
      calendarEntitled: true,
      meetingsEntitled: true,
    };
    // Der Website-Creator hat `site_skizze`, aber kein `site_form_anlegen`: erst beide
    // Kataloge zusammen kennen jeden Namen.
    const tools = {
      ...buildFor(RECHERCHE_TURN, all),
      ...buildFor(RECHERCHE_TURN, { ...all, siteCreate: true }),
    };
    for (const group of DEFERRABLE_GROUPS) {
      for (const name of group.tools) {
        // Schlägt fehl, sobald ein Werkzeug umbenannt oder ausgebaut wurde —
        // dann gehört der Name in `DEFERRABLE_GROUPS` mitgezogen.
        expect(Object.keys(tools)).toContain(name);
      }
    }
  });

  it('spart auf einem Recherche-Turn mindestens 5.000 Tokens', () => {
    const tools = buildFor(RECHERCHE_TURN);
    const scope = createToolScope({
      toolNames: Object.keys(tools),
      userText: RECHERCHE_TURN,
      enforce: true,
    });
    Object.assign(tools, scope.loaderTools());

    const alle = tokensOf(tools, Object.keys(tools));
    const active = scope.activeTools();
    expect(active).toBeDefined();
    const gezeigt = tokensOf(tools, active ?? []);

    // Gemessen am 27.09.2026: 10.421 → 4.429 (Schätzung).
    expect(alle - gezeigt).toBeGreaterThanOrEqual(5_000);
  });

  it('hält den gezeigten Katalog eines Recherche-Turns unter 7.500 Tokens', () => {
    const tools = buildFor(RECHERCHE_TURN);
    const scope = createToolScope({
      toolNames: Object.keys(tools),
      userText: RECHERCHE_TURN,
      enforce: true,
    });
    Object.assign(tools, scope.loaderTools());

    // Gemessen am 27.09.2026: ~4.400. Am 05.11.2026: 5.077 — kein neues
    // Werkzeug, sondern zwei Sammlungen mehr im Enum von `gruenerator_search`
    // (Landtag NRW und Abgeordnetenhaus Berlin, freigegeben in #5312;
    // `gruenerator_search` allein 1.098). Am 09.11.2026: 5.337 nach dem
    // Wahlprüfsteine-Notebook (#5536) — über der alten Grenze 5.300. Die
    // Grenze steht seitdem bewusst bei 7.500 (#5547): jede neue Sammlung im
    // Enum hätte sonst eine Beschreibung anderswo gekürzt.
    expect(tokensOf(tools, scope.activeTools() ?? [])).toBeLessThan(7_500);
  });

  it('kostet jeder Lader weniger als 250 Tokens', () => {
    const tools = buildFor(RECHERCHE_TURN, {
      sitesEntitled: true,
      schedulePollsEntitled: true,
      calendarEntitled: true,
      meetingsEntitled: true,
    });
    const loaders = createToolScope({
      toolNames: Object.keys(tools),
      userText: RECHERCHE_TURN,
      enforce: true,
    }).loaderTools();

    for (const group of DEFERRABLE_GROUPS) {
      // Der Rückweg muss auffindbar bleiben — deshalb kein knappes Label,
      // sondern eine Beschreibung, die sagt, wann er gemeint ist. Gemessen 188.
      expect(tokensOf(loaders, [group.loaderTool])).toBeLessThan(250);
    }
  });
});
