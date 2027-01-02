/**
 * Die Montage des Turn-Katalogs — was mitkommt und in welcher Reihenfolge.
 *
 * `agenticRespondService.vitest.ts` prüft davon zwei Fälle mit (ein leer
 * zurückkommender MCP-Lader, ein Turn ohne MCP-Absicht), weil es sie für seine
 * eigene Aussage braucht. Hier steht, was das Modul SELBST entscheidet und was
 * dort nicht vorkommt:
 *  - was mit einer VERALTETEN Klebe-Scope passiert (mcp holt neu, agentic wirft
 *    weg — und schliesst dabei den Katalog, sonst bleibt die Verbindung offen),
 *  - dass eine AUSDRÜCKLICHE Erwähnung ihren Ehrlichkeits-Hinweis behält,
 *  - die vier Türen vor dem Rezept-Werkzeug,
 *  - die Montage-REIHENFOLGE: intern → MCP → verwaltete Quellen → Rezept, und
 *    dass jede spätere Stufe eine frühere gleichen Namens überschreibt.
 */
import { jsonSchema, tool } from 'ai';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { buildRecipeCatalog, resolveRecipe } from '../../agents/recipeCatalog.js';

import {
  assembleToolCatalog,
  buildToolReplay,
  isLookupTool,
  priorToolNames,
  priorLookups,
  priorTurnRetrievalFailed,
  wrapAssembledTools,
  type CatalogDeps,
} from './catalogAssembly.js';
import { createToolLoopGuards } from './loopGuards.js';
import { createSourceRegistry } from './sourceRegistry.js';
import { createToolActivity } from './toolActivity.js';
import { createToolImages } from './toolImages.js';
import { type PersistedStep } from './types.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { McpCatalog } from '../../agents/mcpCatalog.js';
import type { SSEWriter } from '../sseHelpers.js';
import type { ThreadToolHistory } from '../threadPersistenceService.js';
import type { UsedRecipeRef } from '../threadToolProjections.js';
import type { ToolSet } from 'ai';

const getThreadLastMcpServer = vi.fn<(threadId: string) => Promise<string | null>>();
const setThreadLastMcpServer = vi.fn<(threadId: string, serverId: string) => Promise<void>>();

vi.mock('../threadPersistenceService.js', () => ({
  getThreadLastMcpServer: (threadId: string, _userId: string) => getThreadLastMcpServer(threadId),
  setThreadLastMcpServer: (threadId: string, _userId: string, serverId: string) =>
    setThreadLastMcpServer(threadId, serverId),
  getRecentThreadSources: async () => [],
  getRecentToolSteps: async () => [],
}));

interface SentEvent {
  event: string;
  data: Record<string, unknown>;
}

function fakeSse(): { sse: SSEWriter; sent: SentEvent[] } {
  const sent: SentEvent[] = [];
  const sse = {
    send: (event: string, data: Record<string, unknown>) => sent.push({ event, data }),
    isEnded: () => false,
  } as unknown as SSEWriter;
  return { sse, sent };
}

function fakeState(overrides: Record<string, unknown> = {}): ChatGraphState {
  return {
    intent: 'agentic',
    userLocale: 'de-DE',
    agentConfig: { identifier: 'gruenerator-universal', userId: 'u1' },
    ...overrides,
  } as unknown as ChatGraphState;
}

const stubTool = (execute: () => Promise<unknown>) =>
  tool({ inputSchema: jsonSchema({ type: 'object' }), execute });

function mcpCatalog(over: Partial<McpCatalog> = {}): McpCatalog {
  return {
    tools: {},
    labels: new Map(),
    catalogSummary: '',
    scopedServerMissing: false,
    scopedServerUnreachable: false,
    driftedServers: [],
    promptHints: [],
    close: async () => {},
    ...over,
  } as unknown as McpCatalog;
}

function deps(over: Partial<CatalogDeps> = {}): CatalogDeps {
  return {
    buildChatToolCatalog: () => ({ tools: { web_search: { execute: async () => ({}) } } }),
    loadMcpCatalog: async () => mcpCatalog(),
    buildRecipeCatalog: async () => [],
    resolveRecipe: async () => null,
    isForeignMcpServer: async () => false,
    ...over,
  } as unknown as CatalogDeps;
}

function assemble(
  state: ChatGraphState,
  d: CatalogDeps,
  opts: {
    threadId?: string | null;
    sse?: SSEWriter;
    resumedSteps?: PersistedStep[];
    lastTurnToolSteps?: PersistedStep[];
    lastTurnRecipes?: UsedRecipeRef[];
  } = {}
) {
  return assembleToolCatalog(
    {
      state,
      sourceRegistry: createSourceRegistry(),
      sse: opts.sse ?? fakeSse().sse,
      threadId: opts.threadId ?? null,
      ...(opts.resumedSteps && { resumedSteps: opts.resumedSteps }),
      ...((opts.lastTurnToolSteps || opts.lastTurnRecipes) && {
        toolHistory: historyWithLastTurn(opts.lastTurnToolSteps ?? [], opts.lastTurnRecipes ?? []),
      }),
    },
    d
  );
}

function historyWithLastTurn(
  steps: PersistedStep[],
  recipes: UsedRecipeRef[] = []
): ThreadToolHistory {
  return {
    artifacts: () => [],
    toolSteps: () => steps,
    lastTurnToolSteps: () => steps,
    lastTurnArtifacts: () => [],
    lastTurnIntent: () => null,
    lastTurnOffer: () => null,
    lastTurnRecipes: () => recipes,
    sources: () => [],
    lastGeneratedImageUrl: () => null,
  };
}

beforeEach(() => {
  getThreadLastMcpServer.mockReset();
  setThreadLastMcpServer.mockReset();
  getThreadLastMcpServer.mockResolvedValue(null);
  setThreadLastMcpServer.mockResolvedValue(undefined);
});

describe('assembleToolCatalog — ausgefallener MCP-Dienst', () => {
  it('verwirft eine veraltete Klebe-Scope — kein ungescopter Rückgriff', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-weg');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true }));

    const assembled = await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
    });

    expect(loadMcpCatalog).toHaveBeenCalledTimes(1);
    expect(loadMcpCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', scope: 'server-weg', threadId: 't1' })
    );
    expect(assembled.mcpCatalog).toBeNull();
    expect(assembled.staleConnectorName).toBeNull();
    expect(setThreadLastMcpServer).not.toHaveBeenCalled();
  });

  // #5602: hat der vorige Zug den Dienst benutzt, muss der Prompt erfahren,
  // dass er fehlt — sonst setzt das Modell die Antworten aus dem Verlauf fort.
  it('meldet den verworfenen Dienst, wenn der vorige Zug ihn benutzt hat', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-weg');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true }));

    const assembled = await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
      lastTurnToolSteps: [
        { toolCallId: 'c1', toolName: 'rateo__suche', args: {}, result: {}, serverName: 'Rateo' },
      ],
    });

    expect(assembled.mcpCatalog).toBeNull();
    expect(assembled.staleConnectorName).toBe('Rateo');
  });

  it('schweigt, wenn der vorige Zug keinen Dienst benutzt hat', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-weg');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true }));

    const assembled = await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
      lastTurnToolSteps: [{ toolCallId: 'c0', toolName: 'web_search', args: {}, result: {} }],
    });

    expect(assembled.staleConnectorName).toBeNull();
  });

  // Team chats: the sticky server was written by whoever used a connector last.
  // Another member's turn must never mount it, and must not be told it is gone.
  it('mounts a sticky server that belongs to another member for nobody', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-von-a');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true }));
    const isForeignMcpServer = vi.fn(async () => true);

    const assembled = await assemble(
      fakeState({ intent: 'agentic' }),
      deps({ loadMcpCatalog, isForeignMcpServer }),
      {
        threadId: 't1',
        lastTurnToolSteps: [
          { toolCallId: 'c1', toolName: 'rateo__suche', args: {}, result: {}, serverName: 'Rateo' },
        ],
      }
    );

    expect(isForeignMcpServer).toHaveBeenCalledWith('u1', 'server-von-a');
    expect(loadMcpCatalog).not.toHaveBeenCalled();
    expect(assembled.mcpCatalog).toBeNull();
    expect(assembled.staleConnectorName).toBeNull();
    expect(setThreadLastMcpServer).not.toHaveBeenCalled();
  });

  it('skips the sticky server when the owner check fails, and still assembles', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-von-a');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());
    const isForeignMcpServer = vi.fn(async () => {
      throw new Error('db down');
    });

    const assembled = await assemble(
      fakeState({ intent: 'agentic' }),
      deps({ loadMcpCatalog, isForeignMcpServer }),
      { threadId: 't1' }
    );

    expect(loadMcpCatalog).not.toHaveBeenCalled();
    expect(assembled.mcpCatalog).toBeNull();
    expect(setThreadLastMcpServer).not.toHaveBeenCalled();
  });

  it('still mounts the sender’s own sticky server', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-von-u1');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());

    await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
    });

    expect(loadMcpCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', scope: 'server-von-u1' })
    );
  });

  describe('fester Konnektor eines Friends', () => {
    const friendContext = { cards: [], folders: [], connectorId: 'fest' };
    const scopeFor = async (over: Record<string, unknown> = {}) => {
      const loadMcpCatalog = vi.fn(async () =>
        mcpCatalog({ labels: new Map([['t', {}]]) as unknown as McpCatalog['labels'] })
      );
      await assemble(fakeState({ friendContext, ...over }), deps({ loadMcpCatalog }), {
        threadId: 't1',
      });
      expect(loadMcpCatalog).toHaveBeenCalledTimes(1);
      return (loadMcpCatalog.mock.calls as unknown as [{ scope: string }][])[0]![0].scope;
    };

    it('füllt die Lücke und wird nicht zum Klebe-Scope', async () => {
      expect(await scopeFor()).toBe('fest');
      expect(setThreadLastMcpServer).not.toHaveBeenCalled();
    });

    // Ein Friend hat genau einen Thread: eine einzige Erwähnung löste den
    // eingestellten Konnektor sonst für immer ab.
    it('geht vor den Klebe-Scope und tritt nur hinter eine Erwähnung zurück', async () => {
      getThreadLastMcpServer.mockResolvedValue('zuletzt');
      expect(await scopeFor()).toBe('fest');
      expect(await scopeFor({ mcpServerScope: 'genannt' })).toBe('genannt');
    });

    it('schweigt, wenn er ausfällt oder fehlt: niemand hat ihn erwähnt', async () => {
      for (const over of [{ scopedServerUnreachable: true }, { scopedServerMissing: true }]) {
        const close = vi.fn(async () => {});
        const assembled = await assemble(
          fakeState({ friendContext }),
          deps({ loadMcpCatalog: async () => mcpCatalog({ ...over, close }) }),
          { threadId: 't1' }
        );
        expect(assembled.mcpCatalog).toBeNull();
        expect(assembled.staleConnectorName).toBeNull();
        expect(close).toHaveBeenCalledTimes(1);
      }
    });
  });

  it('montiert ohne Scope nichts', async () => {
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());

    const assembled = await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
    });

    expect(loadMcpCatalog).not.toHaveBeenCalled();
    expect(assembled.mcpCatalog).toBeNull();
  });

  it('lädt auch einen bekannten Konnektor über den einen Lader und merkt sich die Zeile', async () => {
    // Ein angehefteter Konnektor aus dem localStorage schickt noch den alten
    // Alias; der Klebe-Scope soll danach die Zeilen-ID tragen.
    const loadMcpCatalog = vi.fn(async () =>
      mcpCatalog({
        tools: { wetter__forecast: stubTool(async () => ({})) },
        labels: new Map([['wetter__forecast', { serverName: 'Wetter', toolName: 'forecast' }]]),
        resolvedServerId: 'row-wetter',
      })
    );

    const assembled = await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'system-wetter' }),
      deps({ loadMcpCatalog }),
      { threadId: 't1' }
    );

    expect(loadMcpCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', scope: 'system-wetter', threadId: 't1' })
    );
    expect(Object.keys(assembled.tools)).toContain('wetter__forecast');
    expect(setThreadLastMcpServer).toHaveBeenCalledWith('t1', 'row-wetter');
  });

  it('hängt an den Klebe-Scope-Schreiber ein catch — eine Ablehnung beendet sonst den Prozess', async () => {
    // 10.11.2026: `system-rateo` in einer uuid-Spalte → 22P02, und das nackte
    // `void` beendete den API-Prozess. Vitest fängt unbehandelte Ablehnungen
    // selbst ab, deshalb prüft der Test das catch direkt an der Promise.
    const write = Promise.reject(new Error('22P02'));
    const caught = vi.spyOn(write, 'catch');
    setThreadLastMcpServer.mockReturnValue(write);
    await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'system-wetter' }),
      deps({
        loadMcpCatalog: async () =>
          mcpCatalog({
            tools: { wetter__forecast: stubTool(async () => ({})) },
            labels: new Map([['wetter__forecast', { serverName: 'Wetter', toolName: 'forecast' }]]),
          }),
      }),
      { threadId: 't1' }
    );
    expect(setThreadLastMcpServer).toHaveBeenCalledWith('t1', 'system-wetter');
    expect(caught).toHaveBeenCalled();
  });

  it('montiert auf anderen Intents auch mit Klebe-Scope nichts', async () => {
    getThreadLastMcpServer.mockResolvedValue('sally');
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());

    await assemble(fakeState({ intent: 'web' }), deps({ loadMcpCatalog }), { threadId: 't1' });

    expect(loadMcpCatalog).not.toHaveBeenCalled();
  });

  // `mcp` erzeugt seit #4043 niemand mehr, aber ein vor dem Deploy pausierter
  // Freigabe-Zug kommt mit seinem gespeicherten Zustand zurück.
  it('montiert für einen gespeicherten `mcp`-Zustand weiter', async () => {
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());

    await assemble(fakeState({ intent: 'mcp', mcpServerScope: 'sally' }), deps({ loadMcpCatalog }));

    expect(loadMcpCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', scope: 'sally', threadId: null })
    );
  });

  it('verwirft den Katalog auf einem agentic-Turn und schliesst ihn dabei', async () => {
    getThreadLastMcpServer.mockResolvedValue('server-weg');
    const close = vi.fn(async () => {});
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true, close }));

    const assembled = await assemble(fakeState({ intent: 'agentic' }), deps({ loadMcpCatalog }), {
      threadId: 't1',
    });

    expect(loadMcpCatalog).toHaveBeenCalledTimes(1);
    expect(assembled.mcpCatalog).toBeNull();
    // Ohne dieses close() bleibt die Verbindung des weggeworfenen Katalogs
    // offen — der Aufrufer schliesst nur, was er zurückbekommt.
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('behält den fehlenden Dienst, wenn er AUSDRÜCKLICH erwähnt wurde', async () => {
    const loadMcpCatalog = vi.fn(async () => mcpCatalog({ scopedServerMissing: true }));

    const assembled = await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'sally' }),
      deps({ loadMcpCatalog })
    );

    // Genau EIN Versuch, und das Ergebnis bleibt stehen: nur so kann der Prompt
    // "der erwähnte Dienst ist nicht verbunden" sagen, statt still tool-los zu
    // laufen.
    expect(loadMcpCatalog).toHaveBeenCalledTimes(1);
    expect(assembled.mcpCatalog?.scopedServerMissing).toBe(true);
    expect(getThreadLastMcpServer).not.toHaveBeenCalled();
  });

  it('merkt sich den benutzten Dienst nur bei einem Katalog mit Werkzeugen', async () => {
    const withTools = mcpCatalog({
      tools: { sally_ticket: stubTool(async () => ({})) },
      labels: new Map([['sally_ticket', { serverName: 'Sally', toolName: 'ticket' }]]),
    });
    await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'sally' }),
      deps({ loadMcpCatalog: async () => withTools }),
      { threadId: 't1' }
    );
    expect(setThreadLastMcpServer).toHaveBeenCalledWith('t1', 'sally');

    setThreadLastMcpServer.mockClear();
    await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'sally' }),
      deps({ loadMcpCatalog: async () => mcpCatalog() }),
      { threadId: 't1' }
    );
    expect(setThreadLastMcpServer).not.toHaveBeenCalled();
  });

  it('meldet abgedriftete Dienste als Warnung an den Client', async () => {
    const { sse, sent } = fakeSse();
    await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'sally' }),
      deps({
        loadMcpCatalog: async () => mcpCatalog({ driftedServers: ['Sally hat neue Tools'] }),
      }),
      { sse }
    );
    expect(sent).toEqual([
      { event: 'warning', data: { code: 'mcp_tools_drifted', message: 'Sally hat neue Tools' } },
    ]);
  });

  it('lädt gar nichts, wenn kein Nutzer am Turn hängt', async () => {
    const loadMcpCatalog = vi.fn(async () => mcpCatalog());
    await assemble(
      fakeState({ intent: 'agentic', agentConfig: { identifier: 'x' } }),
      deps({ loadMcpCatalog })
    );
    expect(loadMcpCatalog).not.toHaveBeenCalled();
  });
});

describe('assembleToolCatalog — Rezept-Werkzeug', () => {
  const catalog = [
    {
      key: 'presse',
      mention: 'presse',
      title: 'Pressemitteilung',
      description: 'PM',
      source: 'system' as const,
      id: null,
      origin: 'system' as const,
      ownerName: null,
    },
  ];
  const withRecipes = (over: Partial<CatalogDeps> = {}) =>
    deps({ buildRecipeCatalog: async () => catalog, ...over });

  it('montiert rezept_laden, wenn nichts die Textform schon festlegt', async () => {
    const assembled = await assemble(fakeState(), withRecipes());
    expect(assembled.tools.rezept_laden).toBeDefined();
    expect(assembled.recipeCatalog).toHaveLength(1);
  });

  // `methode_laden` wird nicht mehr montiert — auch nicht, wenn der Katalog
  // eine Methode trägt; `rezept_laden` bleibt montiert.
  it('montiert methode_laden nie, auch nicht bei einem Methoden-Rezept im Katalog', async () => {
    const rechtsstand = { ...catalog[0]!, key: 'rechtsstand', mention: 'rechtsstand' };
    const assembled = await assemble(
      fakeState(),
      withRecipes({ buildRecipeCatalog: async () => [...catalog, rechtsstand] })
    );
    expect(assembled.tools.methode_laden).toBeUndefined();
    expect(assembled.tools.rezept_laden).toBeDefined();
  });

  it('montiert rezept_laden weiter, wenn nur ein Methoden-Rezept aktiv ist', async () => {
    const assembled = await assemble(
      fakeState({ methodSkillMentions: ['bundestagsrecherche'] }),
      withRecipes({
        resolveRecipe: async ({ mention }) => ({
          title: `Titel ${mention}`,
          body: 'Methodenrumpf',
          source: 'system',
        }),
      } as Partial<CatalogDeps>)
    );
    expect(assembled.tools.rezept_laden).toBeDefined();
    expect(assembled.recipeRegistry.mentions).toEqual(['bundestagsrecherche']);
    expect(assembled.recipeRegistry.render()).toContain(
      '## RECHERCHE-METHODE: Titel bundestagsrecherche'
    );
  });

  it('legt die Methode neben eine gewählte Textsorte und lässt rezept_laden offen', async () => {
    const assembled = await assemble(
      fakeState({ activeSkillMention: 'presse', methodSkillMentions: ['bundestagsrecherche'] }),
      withRecipes({
        buildRecipeCatalog: async () => [
          ...catalog,
          { ...catalog[0]!, mention: 'instagram', title: 'Instagram' },
        ],
        resolveRecipe: async ({ mention }) => ({
          id: null,
          mention,
          title: `Titel ${mention}`,
          body: 'Methodenrumpf',
          source: 'system',
        }),
      } as Partial<CatalogDeps>)
    );
    expect(assembled.tools.rezept_laden).toBeDefined();
    expect(assembled.recipeRegistry.mentions).toEqual(['presse', 'bundestagsrecherche']);
  });

  // #5479: nach einer ask_human-Rückfrage schrieb die Fortsetzung ohne das
  // Rezept, das der pausierte Zug geladen hatte — „Lücke lassen" ergab dann
  // „Wir prüfen derzeit …" statt eines Platzhalters.
  it('lädt die Rezepte des pausierten Zuges bei der Fortsetzung wieder', async () => {
    const step = (result: Record<string, unknown>): PersistedStep => ({
      toolCallId: 'c1',
      toolName: 'rezept_laden',
      args: { rezept: 'buergermail' },
      result,
    });
    const assembled = await assemble(
      fakeState(),
      withRecipes({
        resolveRecipe: async ({ mention }) => ({
          title: `Titel ${mention}`,
          body: 'Rezeptrumpf',
          source: 'system',
        }),
      } as Partial<CatalogDeps>),
      {
        resumedSteps: [
          step({ rezept: 'buergermail', geladen: true }),
          step({ rezept: 'presse', geladen: false, grund: 'abgelehnt' }),
        ],
      }
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['buergermail']);
    expect(assembled.recipeRegistry.render()).toContain('Rezeptrumpf');
  });

  it('lädt ein gespeichertes fremdes Rezept über Zeilen-id statt über die Mention neu', async () => {
    const LIB_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
    const resolveRecipe = vi.fn(
      async ({ mention, recipeId }: { mention: string | null; recipeId?: string | null }) =>
        recipeId === LIB_ID
          ? {
              id: LIB_ID,
              mention: mention ?? 'presse',
              title: 'Fremd',
              body: 'Fremdrumpf',
              source: 'user' as const,
            }
          : {
              id: null,
              mention: mention ?? 'presse',
              title: 'Sys',
              body: 'Sysrumpf',
              source: 'system' as const,
            }
    );
    const assembled = await assemble(
      fakeState(),
      withRecipes({ resolveRecipe } as unknown as Partial<CatalogDeps>),
      {
        resumedSteps: [
          {
            toolCallId: 'c1',
            toolName: 'rezept_laden',
            args: { rezept: 'presse-aaaaaa' },
            // Doppelt: zweimal dasselbe geladene Rezept darf nur einmal landen.
            result: { rezept: 'presse-aaaaaa', mention: 'presse', rezeptId: LIB_ID, geladen: true },
          },
          {
            toolCallId: 'c2',
            toolName: 'rezept_laden',
            args: { rezept: 'presse-aaaaaa' },
            result: { rezept: 'presse-aaaaaa', mention: 'presse', rezeptId: LIB_ID, geladen: true },
          },
        ],
      }
    );
    expect(resolveRecipe).toHaveBeenCalledTimes(1);
    expect(resolveRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ mention: 'presse', recipeId: LIB_ID })
    );
    expect(assembled.recipeRegistry.size).toBe(1);
    expect(assembled.recipeRegistry.has(LIB_ID)).toBe(true);
    expect(assembled.recipeRegistry.render()).toContain('Fremdrumpf');
  });

  // #5804: ohne `antragsgruen_seite_anlegen` lud das Modell `antragsgruen-seite`
  // und meldete die Seite als angelegt.
  it('lässt ein Methoden-Rezept weg, dessen Werkzeuge alle fehlen', async () => {
    const seite = {
      ...catalog[0]!,
      key: 'antragsgruen-seite',
      mention: 'antragsgruen-seite',
      recommendedTools: ['antragsgruen_seite_anlegen'],
    };
    const assembled = await assemble(
      fakeState(),
      withRecipes({ buildRecipeCatalog: async () => [...catalog, seite] })
    );
    expect(assembled.recipeCatalog.map((e) => e.key)).toEqual(['presse']);
  });

  it('behält eine Textsorte, auch wenn ihre empfohlenen Werkzeuge fehlen', async () => {
    const presse = { ...catalog[0]!, recommendedTools: ['nicht_montiert'] };
    const assembled = await assemble(
      fakeState(),
      withRecipes({ buildRecipeCatalog: async () => [presse] })
    );
    expect(assembled.recipeCatalog).toEqual([{ ...presse, recommendedTools: [] }]);
  });

  it('montiert es NICHT, wenn der Katalog leer ist', async () => {
    const assembled = await assemble(fakeState(), deps({ buildRecipeCatalog: async () => [] }));
    expect(assembled.tools.rezept_laden).toBeUndefined();
    expect(assembled.recipeCatalog).toEqual([]);
  });

  const resolvePinned = async ({
    mention,
    recipeId,
  }: {
    mention: string | null;
    recipeId?: string | null;
  }) => ({
    id: recipeId ?? null,
    mention: mention ?? 'presse',
    title: 'Pressemitteilung',
    body: 'Pinnrumpf',
    source: 'system' as const,
  });

  it('montiert rezept_laden neben einem erwähnten Rezept und lässt es aus dem Katalog', async () => {
    const buildRecipeCatalog = vi.fn(async () => [
      ...catalog,
      {
        key: 'instagram',
        mention: 'instagram',
        title: 'Instagram',
        description: 'Post',
        source: 'system' as const,
        id: null,
        origin: 'system' as const,
        ownerName: null,
      },
    ]);
    const assembled = await assemble(
      fakeState({ activeSkillMention: 'presse' }),
      withRecipes({ buildRecipeCatalog, resolveRecipe: resolvePinned } as Partial<CatalogDeps>)
    );
    expect(buildRecipeCatalog).toHaveBeenCalled();
    expect(assembled.tools.rezept_laden).toBeDefined();
    expect(assembled.recipeCatalog.map((e) => e.mention)).toEqual(['instagram']);
  });

  it('registriert das erwähnte Rezept gepinnt', async () => {
    const assembled = await assemble(
      fakeState({ activeSkillMention: 'presse' }),
      withRecipes({ resolveRecipe: resolvePinned } as Partial<CatalogDeps>)
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['presse']);
    expect(assembled.recipeRegistry.pinnedTitle).toBe('Pressemitteilung');
    expect(assembled.recipeRegistry.render()).toContain('Pinnrumpf');
  });

  it('schweigt bei einem eigenen Thread-Prompt — ausser die Rolle bringt ihn mit', async () => {
    const gesperrt = await assemble(fakeState({ customSystemPrompt: 'Sei knapp.' }), withRecipes());
    expect(gesperrt.tools.rezept_laden).toBeUndefined();

    // Eine Katalog-Rolle ist server-eigen: sie soll ihr Rezept holen dürfen.
    const rolle = await assemble(
      fakeState({ customSystemPrompt: 'Presse & Social-Media', roleBausteinActive: true }),
      withRecipes()
    );
    expect(rolle.tools.rezept_laden).toBeDefined();
  });

  // Gegenprobe zu #2928: dort geht die ausdrückliche Wahl im Prompt-Zweig
  // wieder auf (`resolveEffectiveRecipeMention`) — HIER bleibt sie zu, und das
  // ist richtig. Das Werkzeug lädt ein ZWEITES Rezept; die Wahl steckt längst
  // im Systemprompt. Beide Klauseln greifen, jede für sich.
  it('schweigt bei gewähltem Rezept UND eigenem Thread-Prompt', async () => {
    const buildRecipeCatalog = vi.fn(async () => catalog);
    const assembled = await assemble(
      fakeState({ customSystemPrompt: 'Ich bin …', activeSkillMention: 'presse-hessen-partei' }),
      withRecipes({ buildRecipeCatalog })
    );
    expect(buildRecipeCatalog).not.toHaveBeenCalled();
    expect(assembled.tools.rezept_laden).toBeUndefined();
  });

  it('montiert rezept_laden neben einem per Id gepinnten Rezept und lässt es aus dem Katalog', async () => {
    const assembled = await assemble(
      fakeState({ activeSkillMention: null, activeRecipeId: 'row-1' }),
      withRecipes({
        buildRecipeCatalog: async () => [
          { ...catalog[0]!, key: 'mein-stil', mention: 'mein-stil', id: 'row-1' },
        ],
        resolveRecipe: resolvePinned,
      } as Partial<CatalogDeps>)
    );
    expect(assembled.recipeRegistry.pinnedTitle).toBe('Pressemitteilung');
    expect(assembled.recipeCatalog).toEqual([]);
    expect(assembled.tools.rezept_laden).toBeUndefined();
  });

  it('respektiert das ausgeschaltete Werkzeug', async () => {
    const assembled = await assemble(
      fakeState({ enabledTools: { rezept_laden: false } }),
      withRecipes()
    );
    expect(assembled.tools.rezept_laden).toBeUndefined();
  });
});

describe('assembleToolCatalog — Rezept eines Ein-Rezept-LV-Agenten', () => {
  const buergerBerlin = {
    identifier: 'gruenerator-buergeranfragen-berlin',
    defaultRecipeMention: 'buerger-berlin',
    userId: 'u1',
  };
  const withSearch = (over: Partial<CatalogDeps> = {}) =>
    deps({
      buildChatToolCatalog: () => ({
        tools: { gruenerator_search: { execute: async () => ({}) } },
      }),
      resolveRecipe: async ({ mention }) => ({
        id: null,
        mention,
        title: `Titel ${mention}`,
        body: 'Rumpf',
        source: 'system',
      }),
      ...over,
    } as Partial<CatalogDeps>);

  it('lädt das Rezept vorab, samt den montierten empfohlenen Werkzeugen', async () => {
    const assembled = await assemble(
      fakeState({
        agentConfig: buergerBerlin,
        lastUserTextNoMentions: 'Frau M. fragt nach der U-Bahn …',
      }),
      withSearch()
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['buerger-berlin']);
    expect(assembled.recipeRegistry.render()).toContain(
      'Für dieses Rezept geeignete Werkzeuge: gruenerator_search.'
    );
  });

  // Review #5486: die Fortsetzung registriert die Wahl des Modells nicht als
  // `preloaded` — sonst stünden Default und gewählte Textsorte nebeneinander.
  it('lässt eine im pausierten Zug gewählte Textsorte den Default wieder verdrängen', async () => {
    const assembled = await assemble(
      fakeState({
        agentConfig: buergerBerlin,
        lastUserTextNoMentions: 'Frau M. fragt nach der U-Bahn …',
      }),
      withSearch(),
      {
        resumedSteps: [
          {
            toolCallId: 'c1',
            toolName: 'rezept_laden',
            args: { rezept: 'presse' },
            result: { rezept: 'presse', geladen: true },
          },
        ],
      }
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['presse']);
  });

  it('lädt den Agent-Default nicht, wenn die Person selbst ein Rezept gewählt hat', async () => {
    const resolveRecipe = vi.fn();
    const assembled = await assemble(
      fakeState({
        agentConfig: buergerBerlin,
        activeSkillMention: 'presse',
        lastUserTextNoMentions: 'Schreib eine PM',
      }),
      withSearch({ resolveRecipe } as Partial<CatalogDeps>)
    );
    // Nur die Wahl wird aufgelöst, nie der Default `buerger-berlin`.
    expect(resolveRecipe).toHaveBeenCalledTimes(1);
    expect(resolveRecipe).toHaveBeenCalledWith(expect.objectContaining({ mention: 'presse' }));
    expect(assembled.recipeRegistry.size).toBe(0);
  });

  it('lädt nichts auf einer Plauder- oder Produktfrage', async () => {
    const assembled = await assemble(
      fakeState({ agentConfig: buergerBerlin, lastUserTextNoMentions: 'was kannst du?' }),
      withSearch()
    );
    expect(assembled.recipeRegistry.size).toBe(0);
  });

  it('lässt LV-PR-Agenten beim Selbstladen', async () => {
    const assembled = await assemble(
      fakeState({
        agentConfig: {
          identifier: 'gruenerator-oeffentlichkeitsarbeit-saarland',
          defaultRecipeMention: 'presse-saarland',
          userId: 'u1',
        },
        lastUserTextNoMentions: 'Schreib eine PM zur Saarbahn',
      }),
      withSearch()
    );
    expect(assembled.recipeRegistry.size).toBe(0);
  });
});

// Auf einem Prosa-Turn im Loop trägt die Registry den Default JEDES Agenten —
// dieselben Turns, auf denen `respondNode` ihn bis 11/2026 als Fragment in den
// Systemprompt schrieb. Live gemessen: ein eigener Agent mit eigenem Rezept als
// Default lud es über `rezept_laden` ein zweites Mal (ein Aufruf, ~4 s).
describe('assembleToolCatalog — Agent-Default auf Prosa-Turns im Loop', () => {
  const ownAgent = {
    identifier: 'mein-agent',
    defaultRecipeMention: 'mein-rezept',
    isUserAgent: true,
    userId: 'u1',
  };
  const prose = { intent: 'agentic', loopDemotedFromProse: 'produktion' };
  const resolving = () =>
    vi.fn(async ({ mention, recipeId }: { mention: string | null; recipeId?: string | null }) => ({
      id: recipeId ?? null,
      mention: mention ?? 'aus-der-zeile',
      title: `Titel ${mention ?? recipeId}`,
      body: 'Rumpf',
      source: 'user' as const,
    }));

  it('lädt den Default eines eigenen Agenten vor', async () => {
    const resolveRecipe = resolving();
    const assembled = await assemble(
      fakeState({
        ...prose,
        agentConfig: ownAgent,
        lastUserTextNoMentions: 'Schreib was zu Radwegen',
      }),
      deps({ resolveRecipe } as Partial<CatalogDeps>)
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['mein-rezept']);
    expect(resolveRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ mention: 'mein-rezept', recipeId: null })
    );
  });

  it('nimmt die gepinnte Zeile (`defaultRecipeId`) vor der Mention', async () => {
    const resolveRecipe = resolving();
    const assembled = await assemble(
      fakeState({
        ...prose,
        agentConfig: { ...ownAgent, defaultRecipeId: 'row-1' },
        lastUserTextNoMentions: 'Schreib was zu Radwegen',
      }),
      deps({ resolveRecipe } as Partial<CatalogDeps>)
    );
    expect(resolveRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ mention: null, recipeId: 'row-1' })
    );
    expect(assembled.recipeRegistry.has('row-1')).toBe(true);
  });

  it('lässt den Default auf einem Recherche-Turn beim Selbstladen', async () => {
    const resolveRecipe = resolving();
    const assembled = await assemble(
      fakeState({
        agentConfig: ownAgent,
        lastUserTextNoMentions: 'Was sagt das Programm zu Radwegen?',
      }),
      deps({ resolveRecipe } as Partial<CatalogDeps>)
    );
    expect(resolveRecipe).not.toHaveBeenCalled();
    expect(assembled.recipeRegistry.size).toBe(0);
  });

  it('lässt den Default weichen, wenn das Modell eine andere Textsorte lädt', async () => {
    const assembled = await assemble(
      fakeState({
        ...prose,
        agentConfig: ownAgent,
        lastUserTextNoMentions: 'Schreib einen Insta-Post',
      }),
      deps({ resolveRecipe: resolving() } as Partial<CatalogDeps>)
    );
    expect(
      assembled.recipeRegistry.register({
        mention: 'instagram',
        id: null,
        title: 'Instagram',
        body: 'Insta-Rumpf',
        source: 'system',
      })
    ).toBe('registered');
    expect(assembled.recipeRegistry.mentions).toEqual(['instagram']);
  });

  it('lädt nichts unter einer Persona', async () => {
    const resolveRecipe = resolving();
    await assemble(
      fakeState({
        ...prose,
        agentConfig: ownAgent,
        customSystemPrompt: 'Du bist eine Rolle.',
        lastUserTextNoMentions: 'Schreib was zu Radwegen',
      }),
      deps({ resolveRecipe } as Partial<CatalogDeps>)
    );
    expect(resolveRecipe).not.toHaveBeenCalled();
  });
});

describe('assembleToolCatalog — disableMcp (headless, #3221)', () => {
  it('lädt keinen Konnektor — auch nicht bei mcp-Intent mit Scope', async () => {
    const loadMcp = vi.fn(async () => mcpCatalog());
    const assembled = await assembleToolCatalog(
      {
        state: fakeState({ intent: 'agentic', mcpServerScope: 'system-bahn' }),
        sourceRegistry: createSourceRegistry(),
        sse: fakeSse().sse,
        disableMcp: true,
        threadId: 't1',
      },
      deps({ loadMcpCatalog: loadMcp })
    );
    expect(loadMcp).not.toHaveBeenCalled();
    expect(assembled.mcpCatalog).toBeNull();
  });

  it('reicht searchToolKeys an den Werkzeugkatalog durch', async () => {
    const build = vi.fn(() => ({ tools: {} }));
    await assembleToolCatalog(
      {
        state: fakeState(),
        sourceRegistry: createSourceRegistry(),
        sse: fakeSse().sse,
        searchToolKeys: ['search', 'web'],
        threadId: 't1',
      },
      deps({ buildChatToolCatalog: build } as never)
    );
    expect(build).toHaveBeenCalledWith(
      expect.objectContaining({ searchToolKeys: ['search', 'web'] })
    );
  });
});

describe('assembleToolCatalog — ask_human (Loop-Rückfrage, #3220)', () => {
  it('montiert ask_human nur mit Thread — ohne Resume-Weg keine Frage', async () => {
    const withThread = await assemble(fakeState(), deps(), { threadId: 't1' });
    expect('ask_human' in withThread.tools).toBe(true);

    const withoutThread = await assemble(fakeState(), deps(), { threadId: null });
    expect('ask_human' in withoutThread.tools).toBe(false);
  });

  it('respektiert den Aus-Schalter CHAT_LOOP_ASK_HUMAN=false', async () => {
    process.env.CHAT_LOOP_ASK_HUMAN = 'false';
    try {
      const assembled = await assemble(fakeState(), deps(), { threadId: 't1' });
      expect('ask_human' in assembled.tools).toBe(false);
    } finally {
      delete process.env.CHAT_LOOP_ASK_HUMAN;
    }
  });
});

describe('assembleToolCatalog — Montage-Reihenfolge', () => {
  it('montiert intern → Konnektor → Rezept, spätere gewinnen', async () => {
    const order: string[] = [];
    const mark = (tag: string) => stubTool(async () => tag);
    const assembled = await assemble(
      fakeState({ intent: 'agentic', mcpServerScope: 'sally' }),
      deps({
        buildChatToolCatalog: () => {
          order.push('intern');
          return {
            tools: { web_search: mark('intern'), geteilt: mark('intern') },
            toolNames: ['web_search', 'geteilt'],
          };
        },
        loadMcpCatalog: async () => {
          order.push('mcp');
          return mcpCatalog({
            tools: { sally_ticket: mark('mcp'), geteilt: mark('mcp') },
            labels: new Map([['sally_ticket', { serverName: 'Sally', toolName: 'ticket' }]]),
          });
        },
        buildRecipeCatalog: async () => {
          order.push('rezept');
          return [
            {
              key: 'presse',
              mention: 'presse',
              title: 'PM',
              description: 'd',
              source: 'system' as const,
              id: null,
              origin: 'system' as const,
              ownerName: null,
            },
          ];
        },
      })
    );

    expect(order).toEqual(['intern', 'mcp', 'rezept']);
    // Provider order (toolOrder.ts): core, native, connectors last.
    expect(Object.keys(assembled.tools)).toEqual([
      'web_search',
      'rezept_laden',
      'geteilt',
      'sally_ticket',
    ]);
    // Object.assign in Montage-Reihenfolge: der zuletzt montierte Namensvetter
    // gewinnt. Damit entscheidet die Reihenfolge, nicht der Zufall.
    const geteilt = assembled.tools.geteilt as { execute: () => Promise<string> };
    expect(await geteilt.execute()).toBe('mcp');
    expect([...assembled.toolLabels.keys()]).toEqual(['sally_ticket']);
  });
});

describe('wrapAssembledTools — Labels der Verbindungs-Werkzeuge', () => {
  const wrap = (toolLabels: Map<string, { serverName: string; toolName: string }>) => {
    const { sse, sent } = fakeSse();
    const steps: PersistedStep[] = [];
    const wrapped = wrapAssembledTools(
      { sally_ticket: { execute: async () => ({ ok: true }) } } as unknown as ToolSet,
      {
        sse,
        guards: createToolLoopGuards({ searchToolNames: new Set(), getSourceCount: () => 0 }),
        recordStep: (s) => steps.push(s),
        perCallTimeoutMs: 20_000,
        toolActivity: createToolActivity(),
        toolImages: createToolImages(),
        toolLabels,
        getTextOffset: () => 0,
      }
    );
    return { wrapped, sent, steps };
  };

  const call = (wrapped: ToolSet) =>
    (wrapped['sally_ticket'] as { execute: (i: unknown, o: unknown) => Promise<unknown> }).execute(
      {},
      { toolCallId: 'c1' }
    );

  it('gibt der Karte Titel und Servernamen, wenn ein Label existiert', async () => {
    const { wrapped, sent, steps } = wrap(
      new Map([['sally_ticket', { serverName: 'Sally', toolName: 'ticket' }]])
    );
    await call(wrapped);
    expect(sent[0].data).toMatchObject({ title: 'Sally · ticket…', serverName: 'Sally' });
    // Der Servername wandert in den Schritt, damit ein späterer Turn weiß,
    // welcher Dienst den Aufruf beantwortet hat.
    expect(steps[0]).toMatchObject({ serverName: 'Sally' });
  });

  it('lässt beide Felder weg, wenn der Turn gar keine Verbindungs-Werkzeuge hat', async () => {
    const { wrapped, sent, steps } = wrap(new Map());
    await call(wrapped);
    expect(sent[0].data).not.toHaveProperty('title');
    expect(sent[0].data).not.toHaveProperty('serverName');
    expect(steps[0]).not.toHaveProperty('serverName');
  });
});

describe('priorToolNames', () => {
  const history = (steps: PersistedStep[]) => ({
    artifacts: () => [],
    toolSteps: () => steps,
    lastTurnToolSteps: () => [],
    lastTurnArtifacts: () => [],
    lastTurnIntent: () => null,
    lastTurnOffer: () => null,
    lastTurnRecipes: () => [],
    sources: () => [],
    lastGeneratedImageUrl: () => null,
  });

  it('lässt Verbindungs-Schritte weg — ihr Anschluss hat einen eigenen Weg', () => {
    expect(
      priorToolNames(
        history([
          { toolCallId: 'c0', toolName: 'gruenerator_search', args: {}, result: {} },
          { toolCallId: 'c1', toolName: 'm1__search', args: {}, result: {}, serverName: 'Notion' },
        ])
      )
    ).toEqual(['gruenerator_search']);
  });

  it('ohne Thread ist die Liste leer', () => {
    expect(priorToolNames(null)).toEqual([]);
  });
});

describe('isLookupTool', () => {
  it('web_search schlägt nach', () => {
    expect(isLookupTool('web_search')).toBe(true);
  });

  it.each([
    'edit_document',
    'gruenerator_examples_search',
    'rezept_laden',
    'ask_human',
    'meine_inhalte_laden',
    'website_werkzeug_laden',
    'parlament_werkzeuge_laden',
  ])('%s nicht', (name) => {
    expect(isLookupTool(name)).toBe(false);
  });
});

describe('priorTurnRetrievalFailed', () => {
  const step = (toolName: string, ok: boolean): PersistedStep => ({
    toolCallId: `c-${toolName}`,
    toolName,
    args: {},
    result: ok ? { results: [] } : { error: 'Notebook nicht gefunden oder kein Zugriff.' },
    ...(ok ? {} : { ok: false as const }),
  });

  it('jeder Abruf gescheitert → true (#3778: zweimal notebooks)', () => {
    expect(priorTurnRetrievalFailed([step('notebooks', false), step('notebooks', false)])).toBe(
      true
    );
  });

  it('ein Abruf gelang → false, der Turn hat etwas zum Mitführen', () => {
    expect(priorTurnRetrievalFailed([step('notebooks', false), step('web_search', true)])).toBe(
      false
    );
  });

  it('nur gescheiterte Aktionen → false, es wurde nichts zu holen versucht', () => {
    expect(priorTurnRetrievalFailed([step('generate_image', false)])).toBe(false);
  });

  it('kein Schritt → false', () => {
    expect(priorTurnRetrievalFailed([])).toBe(false);
  });

  it('ein gelungenes Rezept oder Gerüst verdeckt die gescheiterten Abrufe nicht', () => {
    expect(
      priorTurnRetrievalFailed([
        step('rezept_laden', true),
        step('gruenerator_examples_search', true),
        step('notebooks', false),
      ])
    ).toBe(true);
  });

  it('ein gelungener toolScope-Lader verdeckt die gescheiterten Abrufe nicht (#3884)', () => {
    expect(
      priorTurnRetrievalFailed([
        step('meine_inhalte_laden', true),
        step('notebooks', false),
        step('notebooks', false),
      ])
    ).toBe(true);
  });

  it('ein gescheitertes Verbindungs-Werkzeug bleibt dem MCP-Anschluss', () => {
    expect(priorTurnRetrievalFailed([{ ...step('m1__search', false), serverName: 'Notion' }])).toBe(
      false
    );
  });
});

/**
 * Was ein Folge-Turn von den Werkzeugen des vorigen wiedersieht.
 *
 * Die Beispiel-Korpora sind EINMALIGES GERÜST: sechs volle Pressemitteilungen,
 * damit der erste Entwurf den Ton trifft. Ab dem zweiten Turn arbeitet der
 * Nutzer am ENTWURF, nicht an den Vorlagen — die dann bloss das Fenster füllen
 * (live 78.044 Zeichen, am 500er-Cap zu einem JSON-Bruchstück zerschnitten).
 */
describe('buildToolReplay — was wiederkommt und was nicht', () => {
  function step(toolName: string, id = toolName): PersistedStep {
    return { toolCallId: id, toolName, args: {}, result: { ok: true } };
  }

  const catalog = {
    gruenerator_search: {},
    web_search: {},
    gruenerator_examples_search: {},
    gruenerator_pressemitteilung_examples: {},
    create_document: {},
  } as unknown as ToolSet;

  async function replayFor(steps: PersistedStep[]): Promise<string[]> {
    const messages = await buildToolReplay({
      threadId: 't1',
      tools: catalog,
      toolHistory: { toolSteps: () => steps } as never,
      onError: () => {},
    });
    const assistant = messages.find((m) => m.role === 'assistant');
    if (!assistant || !Array.isArray(assistant.content)) return [];
    return assistant.content.map((part) => (part as { toolName: string }).toolName);
  }

  it('lässt die Beispiel-Korpora draussen, echte Recherche aber drin', async () => {
    const names = await replayFor([
      step('gruenerator_pressemitteilung_examples'),
      step('gruenerator_examples_search'),
      step('gruenerator_search'),
      step('web_search'),
    ]);
    expect(names).toEqual(['gruenerator_search', 'web_search']);
  });

  it('baut gar keinen Block, wenn NUR Gerüst-Werkzeuge liefen', async () => {
    // Der Testlauf vom 23.08.: ein Turn, der ausschliesslich Vorlagen holte.
    // Vorher stand hier ein abgeschnittenes JSON-Bruchstück im Kontext.
    expect(await replayFor([step('gruenerator_pressemitteilung_examples')])).toEqual([]);
  });

  it('fills the replay window with replayable steps only', async () => {
    // Oldest to newest: seven replayable steps, then the three newest are memory.
    const persisted = [
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => step('web_search', `w${i}`)),
      ...[1, 2, 3].map((i) => step('memory', `m${i}`)),
    ];
    const messages = await buildToolReplay({
      threadId: 't1',
      tools: { ...catalog, memory: {} } as unknown as ToolSet,
      // Like the real projection: the newest `limit` steps, oldest first.
      toolHistory: { toolSteps: (limit = 6) => persisted.slice(-limit) } as never,
      onError: () => {},
    });
    const assistant = messages.find((m) => m.role === 'assistant');
    const ids = (assistant!.content as { toolCallId: string }[]).map((p) => p.toolCallId);
    expect(ids).toEqual(['w2', 'w3', 'w4', 'w5', 'w6', 'w7']);
  });

  it('spielt erzeugende Aktionen als Digest ein, memory bleibt draussen', async () => {
    expect(
      await replayFor([step('create_document'), step('memory'), step('gruenerator_search')])
    ).toEqual(['create_document', 'gruenerator_search']);
  });
});

// Review #5889: der Prompt nennt das eigene Notebook des Agenten — dann darf
// `notebook_quellen` nicht hinter dem „meine Inhalte"-Lader warten.
describe('assembleToolCatalog — Notebook des Agenten bleibt sichtbar', () => {
  const visibleFor = async (defaultNotebookIds: string[], notebookIds?: string[]) => {
    const buildChatToolCatalog = vi.fn(() => ({
      tools: {
        notebook_quellen: { execute: async () => ({}) },
        find_content: { execute: async () => ({}) },
      },
      toolNames: ['notebook_quellen', 'find_content'],
    }));
    const assembled = await assembleToolCatalog(
      {
        state: fakeState({
          agentConfig: { identifier: 'eigener-agent', userId: 'u1', defaultNotebookIds },
          lastUserTextNoMentions: 'Warum sind die Grünen für Rot-Rot-Grün in Berlin?',
          ...(notebookIds && { notebookIds }),
        }),
        sourceRegistry: createSourceRegistry(),
        sse: fakeSse().sse,
        threadId: 't1',
      },
      deps({
        buildChatToolCatalog:
          buildChatToolCatalog as unknown as CatalogDeps['buildChatToolCatalog'],
      })
    );
    return assembled.toolScope.activeTools([]) ?? Object.keys(assembled.tools);
  };

  it('auch wenn der Agent nur an eigene Notebooks gebunden ist', async () => {
    expect(await visibleFor(['6f1c2e9a-0000-4000-8000-000000000001'])).toContain(
      'notebook_quellen'
    );
  });

  // #7151: „Radverkehr" trifft den Hinweis der Gruppe nicht.
  it('auch wenn das eigene Notebook im Chat gewählt ist', async () => {
    const visible = await visibleFor([], ['6f1c2e9a-0000-4000-8000-000000000001']);
    expect(visible).toContain('notebook_quellen');
    expect(visible).not.toContain('find_content');
  });

  it('versteckt es bei einem gewählten System-Notebook', async () => {
    expect(await visibleFor([], ['gruenerator-notebook'])).not.toContain('notebook_quellen');
  });

  it('versteckt es ohne gebundenes Notebook hinter dem Lader', async () => {
    expect(await visibleFor([])).not.toContain('notebook_quellen');
  });
});

// Im Projekt-Chat nennt der Prompt die Docs des Projekts und `read_artifact`;
// „Fasse das Protokoll zusammen" trifft den Hinweis von „meine Inhalte" nicht.
describe('assembleToolCatalog — Projekt-Werkzeuge bleiben im Projekt-Chat sichtbar', () => {
  const visibleFor = async (
    project: { id: string; documentIds: string[] } | null,
    projectTaskBoard: ChatGraphState['projectTaskBoard'] = null,
    friendContext: ChatGraphState['friendContext'] = null
  ) => {
    const buildChatToolCatalog = vi.fn(() => ({
      tools: {
        read_artifact: { execute: async () => ({}) },
        groups: { execute: async () => ({}) },
        boards_tasks: { execute: async () => ({}) },
        media: { execute: async () => ({}) },
      },
      toolNames: ['read_artifact', 'groups', 'boards_tasks', 'media'],
    }));
    const assembled = await assembleToolCatalog(
      {
        state: fakeState({
          agentConfig: { identifier: 'universal', userId: 'u1' },
          lastUserTextNoMentions: 'Fasse das Protokoll zusammen',
          project,
          projectTaskBoard,
          friendContext,
        }),
        sourceRegistry: createSourceRegistry(),
        sse: fakeSse().sse,
        threadId: 't1',
      },
      deps({
        buildChatToolCatalog:
          buildChatToolCatalog as unknown as CatalogDeps['buildChatToolCatalog'],
      })
    );
    return assembled.toolScope.activeTools([]) ?? Object.keys(assembled.tools);
  };

  it('hält read_artifact und groups sichtbar, aber nicht die ganze Gruppe', async () => {
    const visible = await visibleFor({ id: 'g1', documentIds: ['d1'] });
    expect(visible).toEqual(expect.arrayContaining(['read_artifact', 'groups']));
    expect(visible).not.toContain('media');
    expect(visible).not.toContain('boards_tasks');
  });

  it('hält boards_tasks sichtbar, wenn das Projekt ein Aufgaben-Board führt', async () => {
    const visible = await visibleFor(
      { id: 'g1', documentIds: [] },
      { board: { id: 'b1', title: 'Wahlkampf' }, tasks: [], openCount: 0 }
    );
    expect(visible).toContain('boards_tasks');
  });

  it('im Chat mit einem Friend sind Karten und Projekt ohne Projekt sichtbar', async () => {
    const visible = await visibleFor(null, null, {
      friendId: 'social',
      hasSocial: true,
      cards: [],
      folders: [],
      connectorId: null,
    });
    expect(visible).toEqual(expect.arrayContaining(['read_artifact', 'groups', 'boards_tasks']));
    expect(visible).not.toContain('media');
  });

  it('außerhalb von Projekten bleiben sie hinter dem Lader', async () => {
    const visible = await visibleFor(null);
    expect(visible).not.toContain('read_artifact');
    expect(visible).not.toContain('groups');
  });
});

describe('priorLookups (#3931)', () => {
  it('liefert nur eigene Abrufe, mit Begriff, Trefferzahl und Ausgang', () => {
    const steps: PersistedStep[] = [
      {
        toolCallId: 'a',
        toolName: 'find_content',
        args: { action: 'search', query: ' Wärmepumpe ' },
        result: { resultCount: 0, results: [] },
      },
      { toolCallId: 'b', toolName: 'sharepic', args: {}, result: {} },
      { toolCallId: 'c', toolName: 'rezept_laden', args: {}, result: {} },
      {
        toolCallId: 'd',
        toolName: 'm1__search',
        args: { query: 'x' },
        result: {},
        serverName: 'Notion',
      },
      {
        toolCallId: 'e',
        toolName: 'web_search',
        args: { query: 'Solar' },
        result: { error: 'down' },
        ok: false,
      },
      {
        toolCallId: 'f',
        toolName: 'scrape_url',
        args: { url: 'https://example.org' },
        result: { results: [{}, {}] },
      },
    ];
    expect(priorLookups(steps)).toEqual([
      { toolName: 'find_content', query: 'Wärmepumpe', resultCount: 0, failed: false },
      { toolName: 'web_search', query: 'Solar', resultCount: null, failed: true },
      { toolName: 'scrape_url', query: 'https://example.org', resultCount: 2, failed: false },
    ]);
  });
});

describe('assembleToolCatalog — Projekt-Rezept des vorigen Turns', () => {
  const PROJECT_RECIPE = '11111111-1111-4111-8111-111111111111';
  const resolveRecipe = vi.fn(async ({ recipeId }: { recipeId?: string | null }) =>
    recipeId === PROJECT_RECIPE
      ? {
          id: PROJECT_RECIPE,
          mention: 'insta-post-ov',
          title: 'Instagram-Post Ortsverband',
          body: 'Genau drei Hashtags.',
          source: 'user' as const,
        }
      : null
  );
  const withRecipe = () => deps({ resolveRecipe } as unknown as Partial<CatalogDeps>);
  const last = [{ mention: 'insta-post-ov', id: PROJECT_RECIPE }];

  beforeEach(() => {
    resolveRecipe.mockClear();
  });

  it('lädt es im Folgeauftrag vorab, als weichendes Rezept', async () => {
    const assembled = await assemble(
      fakeState({
        projectRecipeIds: [PROJECT_RECIPE],
        lastUserTextNoMentions: 'Noch einer zur Pflanzaktion im März bitte.',
      }),
      withRecipe(),
      { lastTurnRecipes: last }
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['insta-post-ov']);
    expect(assembled.recipeRegistry.pinnedTitle).toBeNull();
  });

  it('trägt auch ein Systemrezept des Projekts über die Mention weiter', async () => {
    const bySystem = vi.fn(async ({ mention }: { mention?: string | null }) =>
      mention === 'wahlpruefstein-berlin'
        ? {
            id: null,
            mention: 'wahlpruefstein-berlin',
            title: 'Wahlprüfsteine Berlin',
            body: 'Frage für Frage.',
            source: 'system' as const,
          }
        : null
    );
    const assembled = await assemble(
      fakeState({
        projectRecipeIds: ['wahlpruefstein-berlin'],
        lastUserTextNoMentions: 'Jetzt bitte den nächsten Katalog.',
      }),
      deps({ resolveRecipe: bySystem } as unknown as Partial<CatalogDeps>),
      { lastTurnRecipes: [{ mention: 'wahlpruefstein-berlin', id: null }] }
    );
    expect(bySystem).toHaveBeenCalledWith(
      expect.objectContaining({ mention: 'wahlpruefstein-berlin', recipeId: null })
    );
    expect(assembled.recipeRegistry.mentions).toEqual(['wahlpruefstein-berlin']);
  });

  it('lässt ein Rezept liegen, das nicht (mehr) im Projekt ist', async () => {
    const assembled = await assemble(
      fakeState({ projectRecipeIds: [], lastUserTextNoMentions: 'Noch einer bitte.' }),
      withRecipe(),
      { lastTurnRecipes: last }
    );
    expect(resolveRecipe).not.toHaveBeenCalled();
    expect(assembled.recipeRegistry.size).toBe(0);
  });

  it('lädt nichts auf eine Plauder- oder Produktfrage', async () => {
    const assembled = await assemble(
      fakeState({ projectRecipeIds: [PROJECT_RECIPE], lastUserTextNoMentions: 'was kannst du?' }),
      withRecipe(),
      { lastTurnRecipes: last }
    );
    expect(assembled.recipeRegistry.size).toBe(0);
  });

  it('weicht einer ausdrücklichen Wahl der Person', async () => {
    await assemble(
      fakeState({
        projectRecipeIds: [PROJECT_RECIPE],
        activeSkillMention: 'presse',
        lastUserTextNoMentions: 'Schreib eine PM',
      }),
      withRecipe(),
      { lastTurnRecipes: last }
    );
    expect(resolveRecipe).not.toHaveBeenCalledWith(
      expect.objectContaining({ recipeId: PROJECT_RECIPE })
    );
  });
});

describe('assembleToolCatalog — a product with a tool allowlist', () => {
  afterEach(() => {
    vi.doUnmock('../../../../config/product.js');
    vi.resetModules();
  });

  it('mounts nothing outside the list except the addressed connector', async () => {
    vi.resetModules();
    const { getProduct } = await import('@gruenerator/shared/products');
    const greendesk = getProduct('greendesk');
    vi.doMock('../../../../config/product.js', () => ({ CURRENT_PRODUCT: greendesk }));
    const restricted = await import('./catalogAssembly.js');

    const assembled = await restricted.assembleToolCatalog(
      {
        state: fakeState({ mcpServerScope: 'wetter' }),
        sourceRegistry: createSourceRegistry(),
        sse: fakeSse().sse,
        threadId: null,
      },
      deps({
        buildChatToolCatalog: (() => ({
          tools: {
            web_search: stubTool(async () => ({})),
            sharepic: stubTool(async () => ({})),
            gruenerator_search: stubTool(async () => ({})),
          },
        })) as unknown as CatalogDeps['buildChatToolCatalog'],
        loadMcpCatalog: async () =>
          mcpCatalog({ tools: { wetter__heute: stubTool(async () => ({})) } }),
      })
    );

    expect(Object.keys(assembled.tools)).toContain('web_search');
    expect(Object.keys(assembled.tools).filter((n) => !greendesk.chatTools?.includes(n))).toEqual([
      'wetter__heute',
    ]);
  });
});

// The site recipes are only an offer where the tool that does the job is mounted,
// which is what the Sites entitlement decides (`toolCatalog`).
describe('assembleToolCatalog — Website-Rezepte nur mit Sites', () => {
  const SITE_RECIPES = ['website', 'linktree', 'visitenkarte-digital'];
  const WITH_SITES = ['search_threads', 'sites_lesen', 'site_anlegen', 'site_form_anlegen'];

  const assembleWith = (names: string[], state: Record<string, unknown> = {}) =>
    assemble(
      fakeState({
        agentConfig: { identifier: 'gruenerator-universal', userId: null },
        ...state,
      }),
      deps({
        buildChatToolCatalog: (() => ({
          tools: Object.fromEntries(names.map((n) => [n, { execute: async () => ({}) }])),
          toolNames: names,
        })) as unknown as CatalogDeps['buildChatToolCatalog'],
        buildRecipeCatalog,
        resolveRecipe,
      })
    );

  it('bietet sie ohne Sites-Freischaltung nicht an', async () => {
    const { recipeCatalog } = await assembleWith(['search_threads']);
    expect(recipeCatalog.map((e) => e.key).filter((k) => SITE_RECIPES.includes(k))).toEqual([]);
  });

  it('bietet sie mit Freischaltung an', async () => {
    const { recipeCatalog } = await assembleWith(WITH_SITES);
    expect(recipeCatalog.map((e) => e.key)).toEqual(expect.arrayContaining(SITE_RECIPES));
  });

  it.each(SITE_RECIPES)('lädt auch das gewählte Rezept %s nur mit Freischaltung', async (m) => {
    const without = await assembleWith(['search_threads'], { activeSkillMention: m });
    expect(without.recipeRegistry.size).toBe(0);
    const entitled = await assembleWith(WITH_SITES, { activeSkillMention: m });
    expect(entitled.recipeRegistry.size).toBe(1);
  });

  // A method recipe the person chose rides in `methodSkillMentions` (`partitionTurnRecipes`).
  it.each(SITE_RECIPES)('lädt %s als gewählte Methode nur mit Freischaltung', async (m) => {
    const without = await assembleWith(['search_threads'], { methodSkillMentions: [m] });
    expect(without.recipeRegistry.size).toBe(0);
    const entitled = await assembleWith(WITH_SITES, { methodSkillMentions: [m] });
    expect(entitled.recipeRegistry.size).toBe(1);
  });
});

// A chosen recipe opens its tools: „Ich bin Kim aus Musterstadt" matches no group's hint.
describe('assembleToolCatalog — Werkzeuge des gewählten Rezepts bleiben sichtbar', () => {
  const NAMES = ['search_threads', 'documents', 'site_anlegen', 'sites_lesen', 'site_bearbeiten'];
  const visibleFor = async (state: Record<string, unknown>) => {
    const assembled = await assemble(
      fakeState({
        agentConfig: { identifier: 'gruenerator-universal', userId: null },
        lastUserTextNoMentions: 'Ich bin Kim aus Musterstadt',
        ...state,
      }),
      deps({
        buildChatToolCatalog: (() => ({
          tools: Object.fromEntries(NAMES.map((n) => [n, { execute: async () => ({}) }])),
          toolNames: NAMES,
        })) as unknown as CatalogDeps['buildChatToolCatalog'],
        resolveRecipe,
      }),
      { threadId: 't1' }
    );
    return assembled.toolScope.activeTools([]) ?? Object.keys(assembled.tools);
  };

  it('ohne Rezept bleiben sie hinter dem Lader', async () => {
    const visible = await visibleFor({});
    expect(visible).not.toContain('site_anlegen');
    expect(visible).not.toContain('search_threads');
  });

  // The client keeps sending the choice on every turn of the thread.
  it.each([
    ['als Methode gewählt', { methodSkillMentions: ['website'] }],
    ['gepinnt', { activeSkillMention: 'website' }],
    [
      'im Folgeturn ohne Werkzeugaufruf davor',
      {
        methodSkillMentions: ['website'],
        messages: [
          { role: 'user', content: 'Ich möchte eine Website' },
          { role: 'assistant', content: 'Wer bist du?' },
          { role: 'user', content: 'Ich bin Kim aus Musterstadt' },
        ],
      },
    ],
  ])('%s: nur die Werkzeuge des Rezepts, nicht die ganze Gruppe', async (_name, state) => {
    const visible = await visibleFor(state);
    expect(visible).toEqual(expect.arrayContaining(['site_anlegen', 'search_threads']));
    expect(visible).not.toContain('documents');
    expect(visible).not.toContain('site_bearbeiten');
  });
});
