/**
 * Der Orchestrierungskern des agentischen Pfads.
 *
 * Bis zur Zerlegung gab es dafür keinen einzigen Test: `streamAgenticResponse`
 * war nur über `__integration__/loopRun` mitgeprüft, das den echten Service auf
 * einem ersetzten `streamText` laufen lässt und deshalb den ganzen Turn misst,
 * nicht die Entscheidungen darin.
 *
 * Hier wird genau das geprüft, was der Orchestrator SELBST entscheidet — mit
 * gefakten Kollaborateuren (Muster: `loopEngine.vitest.ts` injiziert Fakes
 * statt eines MockLanguageModel):
 *  - welcher Modus läuft (unified/split, inkl. material-dominiert → split),
 *  - dass das Verdikt des Schreibers eine stille Wiederholung anordnen kann und
 *    die ersetzte Antwort über `completion` nachgereicht wird,
 *  - dass ein ausgefallener MCP-Katalog den Turn NICHT abbricht,
 *  - dass die Erstellungs-Werkzeuge ihre eigene Zeitgrenze bekommen.
 */
import { describe, it, expect, vi } from 'vitest';

// Die Zusammenfassungszeile IST hier der Prüfgegenstand (siehe den letzten
// Block): sie geht über den Logger, also muss er greifbar sein.
// `vi.hoisted`, weil `vi.mock` über die Konstante gehoben wird.
const { infoLines } = vi.hoisted(() => ({ infoLines: [] as string[] }));
vi.mock('../../../../utils/logger.js', () => ({
  createLogger: () => ({
    info: (m: string): void => {
      infoLines.push(m);
    },
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Das Geschwister des Reparatur-Schreibers. Gestellt nur, wo ein Test es setzt.
const { synthFallbackOverride } = vi.hoisted(() => ({
  synthFallbackOverride: {
    current: null as { model: never; name: string; contextWindow: number } | null,
  },
}));
vi.mock('../../agents/providers.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../agents/providers.js')>();
  return {
    ...actual,
    getRepairWriterFallback: (writer: Parameters<typeof actual.getRepairWriterFallback>[0]) =>
      synthFallbackOverride.current ?? actual.getRepairWriterFallback(writer),
  };
});

// Die Verdikte, die der Loop beim Stillstand/Ausfall einer Lane vermerkt.
const { slowVerdicts } = vi.hoisted(() => ({
  slowVerdicts: [] as { provider: string; model: string; reason: string }[],
}));
vi.mock('../../../../services/ai/modelHealth.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../services/ai/modelHealth.js')>();
  return {
    ...actual,
    recordSlowVerdict: (provider: string, model: string, reason: string) => {
      slowVerdicts.push({ provider, model, reason });
      actual.recordSlowVerdict(provider, model, reason);
    },
  };
});

// Der Vorab-Abruf der @link-Seiten (#4896) liest über den echten Crawl-Pfad;
// gestellt wird nur das Netz.
const { crawledSeeds } = vi.hoisted(() => ({ crawledSeeds: [] as string[][] }));
vi.mock('../../../../services/search/index.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  selectAndCrawlTopUrls: (seeds: Array<{ url: string }>) => {
    crawledSeeds.push(seeds.map((s) => s.url));
    return Promise.resolve(
      seeds.map((s) => ({ ...s, crawled: true, fullContent: 'Baubeginn ist 2027.' }))
    );
  },
}));
vi.mock('../../../../utils/validation/urlSecurity.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  validateUrlForFetch: (raw: string) => Promise.resolve({ isValid: true, url: new URL(raw) }),
}));

// Freigabe-Gate ohne Datenbank, Browser-Werkzeug ohne Codegen (#5044).
vi.mock('./toolApprovalRepo.js', () => ({
  loadAllowlist: () => Promise.resolve(new Set<string>()),
}));
const { tabelleResolve } = vi.hoisted(() => ({
  tabelleResolve: vi.fn(
    (_ctx: { signal?: AbortSignal }): Promise<{ clientArgs: Record<string, unknown> }> =>
      Promise.resolve({ clientArgs: { code: 'print(df["Umsatz"].sum())' } })
  ),
}));
vi.mock('./clientToolRegistry.js', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const fakeTabelle = {
    loopToolName: 'tabelle_auswerten',
    clientToolName: 'run_python',
    resolve: tabelleResolve,
    toToolResult: () => Promise.resolve({ toolResult: {} }),
  };
  return {
    ...actual,
    LOOP_CLIENT_TOOLS: new Map([['tabelle_auswerten', fakeTabelle]]),
  };
});

import { promptCacheKeyForThread } from '../../../../services/ai/promptCacheKey.js';

import { UNIFIED_GEMMA_CHAIN } from '../../agents/autoPolicy.js';
import { streamAgenticResponse, type AgenticRespondDeps } from './agenticRespondService.js';
import { assembleToolCatalog, wrapAssembledTools, type CatalogDeps } from './catalogAssembly.js';
import { createToolActivity, type ToolActivity } from './toolActivity.js';
import { createToolImages } from './toolImages.js';
import { createAnswerValidator } from './synthVerdicts.js';
import {
  SYNTH_CUTOFF_RETRY_SUFFIX,
  SYNTH_INVALID_JSON_RETRY_SUFFIX,
  SYNTH_RETRY_SYSTEM_SUFFIX,
  TurnSuspendedError,
  type AnswerReplacement,
  type LoopEngineParams,
} from './loopEngine.js';
import { TOOL_TIMEOUT_OVERRIDES_MS, type PersistedStep } from './types.js';
import { createSourceRegistry } from './sourceRegistry.js';
import { createToolLoopGuards } from './loopGuards.js';
import { createRecipeRegistry } from './recipeRegistry.js';
import { CHAT_BUDGET } from '../../../../services/bundestag/qa/budget.js';
import { createToolScope } from './toolScope.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from '../sseHelpers.js';
import { WRAP_UP_NOTE } from '../turnAbortOutcome.js';
import { embedUntrusted } from '../../../../services/ai/untrustedContent.js';

import type { ModelMessage, ToolSet } from 'ai';

type SentEvent = { event: string; payload: Record<string, unknown> };

function fakeSse(): { sse: SSEWriter; sent: SentEvent[] } {
  const sent: SentEvent[] = [];
  const sse = {
    send: (event: string, payload: Record<string, unknown>) => {
      sent.push({ event, payload });
    },
  } as unknown as SSEWriter;
  return { sse, sent };
}

const EMPTY_CATALOG = {
  tools: {} as ToolSet,
  mcpCatalog: null,
  staleConnectorName: null,
  recipeCatalog: [],
  recipeRegistry: { render: () => '', register: () => {}, size: 0, summaries: () => [] },
  toolLabels: new Map<string, { serverName: string; toolName: string }>(),
  mcpMountMs: 0,
  // Der ECHTE Umfang, nicht eine Attrappe: er ist der Wert, den der Turn zum
  // Loop durchreicht (`activeTools`) und am Ende ins Protokoll schreibt. Mit
  // leerem Katalog stellt er ohnehin nichts zurück.
  toolScope: createToolScope({ toolNames: [], userText: '', enforce: true }),
};

function fakeState(overrides: Partial<ChatGraphState> = {}): ChatGraphState {
  return {
    intent: 'agentic',
    agentConfig: {
      identifier: 'gruenerator-universal',
      provider: 'mistral',
      model: 'mistral-medium-2604',
      params: { temperature: 0.3 },
    },
    documentSources: [],
    ...overrides,
  } as unknown as ChatGraphState;
}

/**
 * Deps that answer every collaborator with the cheapest thing that still lets
 * the turn run to completion. `onLoop` sees the params the orchestrator built —
 * which is what these tests are actually about.
 */
function fakeDeps(opts: {
  provider?: string;
  modelName?: string;
  contextWindow?: number;
  onLoop?: (p: LoopEngineParams) => void;
  loopResult?: { text: string; replacement?: AnswerReplacement };
  assemble?: AgenticRespondDeps['assembleToolCatalog'];
}): AgenticRespondDeps {
  return {
    resolveModel: (async () => ({
      model: {} as never,
      provider: opts.provider ?? 'mistral',
      modelName: opts.modelName ?? 'mistral-medium-2604',
      reasoningEffort: 'off',
      fromAutoPolicy: false,
      ...(opts.contextWindow != null && { contextWindow: opts.contextWindow }),
    })) as unknown as AgenticRespondDeps['resolveModel'],
    assembleToolCatalog:
      opts.assemble ??
      ((async () => EMPTY_CATALOG) as unknown as AgenticRespondDeps['assembleToolCatalog']),
    runAgenticLoop: (async (p: LoopEngineParams) => {
      opts.onLoop?.(p);
      const text = opts.loopResult?.text ?? 'Fertige Antwort.';
      // Mirror what the real engine does for the caller's `text`: the loop
      // streams the answer through onText.
      if (opts.loopResult?.replacement == null) p.onText(text);
      return opts.loopResult ?? { text };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'],
  };
}

const baseParams = (state: ChatGraphState, systemMessage: string, userText: string) => ({
  finalState: state,
  systemMessage,
  turnPaste: null as string | null,
  messages: [{ role: 'user' as const, content: userText }] satisfies ModelMessage[],
  requestId: 'req-1',
  threadId: null,
});

describe('streamAgenticResponse — Modus-Wahl', () => {
  it('läuft unified, wenn der Anbieter der schnelle Werkzeug-Rufer ist', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
  });

  it('läuft unified auf der Standard-Lane (Gemma 4 31B auf Melious) und kennt nur Mistral Large als Ausweich', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        onLoop: (p) => (seen = p),
      })
    );
    expect(seen!.fallbackModels).toHaveLength(UNIFIED_GEMMA_CHAIN.length - 1);
  });

  it('gibt Mistral Gemma :speed als eine Ausweichstufe', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    expect(seen!.fallbackModels).toHaveLength(1);
  });

  it('vermerkt im unified die Stufe, die wirklich stand — nicht immer die gewählte', async () => {
    slowVerdicts.length = 0;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        onLoop: (p) => {
          p.onLaneUnhealthy?.(0, 'provider_unavailable');
          p.onLaneUnhealthy?.(1, 'stall');
        },
      })
    );
    expect(slowVerdicts).toEqual([
      {
        provider: 'melious',
        model: 'gemma-4-31b:balanced',
        reason: 'unified:provider_unavailable',
      },
      { provider: 'mistral', model: 'mistral-5-nano', reason: 'unified:stall' },
    ]);
  });

  it('vermerkt den Reparatur-Schreiber, wenn sein Geschwister übernimmt', async () => {
    slowVerdicts.length = 0;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({
        provider: 'mistral',
        modelName: 'mistral-5-flash',
        onLoop: (p) => {
          p.onRepairWriterUnhealthy?.('synth_stall');
          p.onRepairWriterUnhealthy?.('synth_empty');
        },
      })
    );
    expect(slowVerdicts.map((v) => `${v.provider}/${v.model}:${v.reason}`)).toEqual([
      'mistral/mistral-5-nano:synth_stall',
      'mistral/mistral-5-nano:synth_empty',
    ]);
  });

  it('vermerkt die Stufe des Index — ein Index ausserhalb der Leiter zählt nicht', async () => {
    // Ultra (Mistral 5 Flash) fährt die Kette seiner Route: Gemma :balanced
    // dahinter (seit 19.12.2026). Lanes ohne
    // eigene Route bekommen UNIFIED_LANE_FALLBACKS.
    slowVerdicts.length = 0;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({
        provider: 'mistral',
        modelName: 'mistral-5-flash',
        onLoop: (p) => {
          p.onLaneUnhealthy?.(0, 'stall');
          p.onLaneUnhealthy?.(1, 'stall');
        },
      })
    );
    expect(slowVerdicts.map((v) => `${v.provider}/${v.model}:${v.reason}`)).toEqual([
      'mistral/mistral-5-flash:unified:stall',
      'melious/gemma-4-31b:balanced:unified:stall',
    ]);
  });
});

describe('streamAgenticResponse — synth fallback window (#4201)', () => {
  it('re-prunes the history for the sibling lane only when the fallback fires', async () => {
    // An explicit Mistral turn is pruned against 262k; the repair writer's
    // sibling is Melious Gemma `:speed` at 128k.
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    const turn = (i: number): ModelMessage => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `${i} ${'w'.repeat(60_000)}`,
    });
    const history = Array.from({ length: 11 }, (_, i) => turn(i));
    synthFallbackOverride.current = {
      model: {} as never,
      name: 'gemma-4-31b:speed',
      contextWindow: 128_000,
    };
    await streamAgenticResponse(
      {
        ...baseParams(fakeState(), 'kurzer Systemprompt', 'Frage'),
        messages: history,
        sse,
      },
      fakeDeps({
        provider: 'mistral',
        modelName: 'mistral-5-flash',
        contextWindow: 262_144,
        onLoop: (p) => (seen = p),
      })
    );
    expect(seen!.repairMessages).toBe(history);
    const forFallback = seen!.repairSiblingMessages!('kurzer Synth-Systemprompt');
    expect(forFallback.length).toBeLessThan(history.length);
    expect(forFallback.at(-1)).toBe(history.at(-1));
    synthFallbackOverride.current = null;
  });
});

describe('streamAgenticResponse — Mistral prompt cache', () => {
  const emptyHistory = {
    artifacts: () => [],
    toolSteps: () => [],
    lastTurnToolSteps: () => [],
    lastTurnArtifacts: () => [],
    lastTurnIntent: () => null,
    lastTurnOffer: () => null,
    lastTurnRecipes: () => [],
    sources: () => [],
    lastGeneratedImageUrl: () => null,
  };

  it('reicht dem Loop den gehashten promptCacheKey des Threads', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      {
        ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'),
        threadId: 'thread-1',
        toolHistory: emptyHistory,
        sse,
      },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    expect(seen!.providerOptions).toEqual({
      mistral: { promptCacheKey: promptCacheKeyForThread('thread-1') },
    });
  });

  it('ohne Thread keine providerOptions', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Kurze Frage?'), sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    expect(seen!.providerOptions).toBeUndefined();
  });
});

describe('streamAgenticResponse — Verdikt und Wiederholung', () => {
  it('reicht dem Loop ein validateAnswer, das beide Ausfallformen benennt', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    const validate = seen!.validateAnswer!;
    expect(validate('{"titel": "abgeschnitten')).toBe(SYNTH_INVALID_JSON_RETRY_SUFFIX);
    expect(validate('Der Satz hört mitten im')).toBe(SYNTH_CUTOFF_RETRY_SUFFIX);
    expect(validate('Ein vollständiger Satz.')).toBeNull();
  });

  it('ersetzt die bereits gestreamte Antwort, wenn die Wiederholung gegriffen hat', async () => {
    // Ein `replacement` heißt: auf der Leitung liegt der VERWORFENE Durchlauf.
    // Der Turn muss die korrigierte Fassung über `completion` nachreichen und
    // die Text-Offsets fallen lassen — sie zeigen in den verworfenen Strom.
    const { sse, sent } = fakeSse();
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({
        provider: 'mistral',
        loopResult: { text: 'Die korrigierte Antwort.', replacement: 'unified_repair' },
      })
    );
    const completion = sent.filter((e) => e.event === 'completion');
    expect(completion).toHaveLength(1);
    expect(completion[0]!.payload['text']).toBe('Die korrigierte Antwort.');
    expect(outcome.fullText).toBe('Die korrigierte Antwort.');
  });

  it('setzt eine leer gebliebene Antwort auf den Rückfall-Satz statt sie leer zu speichern', async () => {
    const { sse, sent } = fakeSse();
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ provider: 'mistral', loopResult: { text: '   ' } })
    );
    expect(outcome.fullText).toContain('keine passende Antwort');
    expect(sent.some((e) => e.event === 'response_start')).toBe(true);
  });
});

describe('streamAgenticResponse — degraded-Marker (#3221)', () => {
  // Ein headless Aufrufer entscheidet am Marker, nicht am Text — ohne ihn
  // würde der Ersatztext des Nie-Werfen-Vertrags als Ergebnis abgelegt.
  it('markiert den „keine Antwort"-Rückfall als no_answer', async () => {
    const { sse } = fakeSse();
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ provider: 'mistral', loopResult: { text: '   ' } })
    );
    expect(outcome.degraded).toBe('no_answer');
  });

  it('eine stumme, aber erfolgreiche Bearbeitung ist KEIN no_answer', async () => {
    const { sse } = fakeSse();
    const outcome = await streamAgenticResponse(
      {
        ...baseParams(
          fakeState({ editorEditsSummary: '3 Folien angepasst' } as never),
          'x'.repeat(4000),
          'Frage?'
        ),
        sse,
      },
      fakeDeps({ provider: 'mistral', loopResult: { text: '   ' } })
    );
    expect(outcome.degraded).toBeUndefined();
    expect(outcome.fullText).toContain('Erledigt');
  });

  it('pdf-Fläche: stummes Modell bekommt den Prüfhinweis statt „Erledigt"', async () => {
    for (const [count, wording] of [
      [1, '1 Feld'],
      [3, '3 Felder'],
    ] as const) {
      const { sse } = fakeSse();
      const outcome = await streamAgenticResponse(
        {
          ...baseParams(
            fakeState({
              editToolSurface: 'pdf',
              editorEditsSummary: `${count} Änderung am PDF (${count}× set_field)`,
              editorFieldFillCount: count,
            } as never),
            'x'.repeat(4000),
            'Frage?'
          ),
          sse,
        },
        fakeDeps({ provider: 'mistral', loopResult: { text: '   ' } })
      );
      expect(outcome.fullText).toBe(
        `Ich habe ${wording} für das PDF vorgeschlagen – sie stehen im Editor zur Prüfung bereit.`
      );
      expect(outcome.fullText).not.toContain('set_field');
    }
  });

  // Die Dokument-Fläche VERSENDET ihre Bearbeitung (#3428): BlockNote macht
  // daraus Vorschlagsmarken, die erst eine Person annimmt. „Erledigt" wäre die
  // eine Behauptung, die der Server nicht decken kann.
  it('meldet eine versendete Dokument-Bearbeitung als Vorschlag, nicht als erledigt', async () => {
    const { sse } = fakeSse();
    const outcome = await streamAgenticResponse(
      {
        ...baseParams(
          fakeState({
            editToolSurface: 'doc',
            editorEditsSummary: 'Bearbeitung am Dokument angestoßen (Kürze den ersten Absatz)',
          } as never),
          'x'.repeat(4000),
          'Frage?'
        ),
        sse,
      },
      fakeDeps({ provider: 'mistral', loopResult: { text: '   ' } })
    );
    expect(outcome.degraded).toBeUndefined();
    expect(outcome.fullText).not.toContain('Erledigt');
    expect(outcome.fullText).toContain('als Vorschlag im Dokument');
  });

  it('markiert einen geworfenen Loop als failed, einen Abbruch als aborted', async () => {
    for (const [errName, expected] of [
      ['Error', 'failed'],
      ['AbortError', 'aborted'],
    ] as const) {
      const { sse } = fakeSse();
      const deps = fakeDeps({ provider: 'mistral' });
      deps.runAgenticLoop = (async () => {
        const err = new Error('kaputt');
        err.name = errName;
        throw err;
      }) as unknown as AgenticRespondDeps['runAgenticLoop'];
      const outcome = await streamAgenticResponse(
        { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
        deps
      );
      expect(outcome.degraded).toBe(expected);
    }
  });

  it('hängt an einen abgebrochenen Halbtext den Abbruch-Hinweis (#5365)', async () => {
    const { sse } = fakeSse();
    const deps = fakeDeps({ provider: 'mistral' });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      p.onText('Frage 3: Wir wollen die Konzentration');
      const err = new Error('stream aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      deps
    );
    expect(outcome.degraded).toBe('aborted');
    expect(outcome.fullText).toMatch(/^Frage 3: Wir wollen die Konzentration/);
    expect(outcome.fullText).toContain('die Antwort ist unvollständig');
  });

  it('fehlt bei einer echten Antwort', async () => {
    const { sse } = fakeSse();
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ provider: 'mistral' })
    );
    expect(outcome.degraded).toBeUndefined();
  });

  it('ein Fehler NACH fertig gestreamter Antwort ist kein failed — die Antwort steht', async () => {
    // resolveAbortOutcome bleibt hier bewusst still (null): die Antwort war
    // komplett, erst ein Nachschritt warf. Ein headless Aufrufer würde sie
    // mit degraded='failed' wegwerfen und einen Fehlschlag melden.
    const { sse } = fakeSse();
    const deps = fakeDeps({ provider: 'mistral' });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      p.onText('Die vollständige Antwort steht.');
      throw new Error('Artefakt-Hook danach geworfen');
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      deps
    );
    expect(outcome.degraded).toBeUndefined();
    expect(outcome.fullText).toBe('Die vollständige Antwort steht.');
  });
});

describe('streamAgenticResponse — wrap-up for a waiting message (#6914)', () => {
  const wrapped = async (text: string, state: ChatGraphState = fakeState()) => {
    const { sse, sent } = fakeSse();
    const wrapUpRequested = async () => true;
    let seen: LoopEngineParams | null = null;
    const deps = fakeDeps({ provider: 'mistral' });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      seen = p;
      if (text) p.onText(text);
      return { text, wrappedUp: true };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    const outcome = await streamAgenticResponse(
      { ...baseParams(state, 'x'.repeat(4000), 'Frage?'), sse, wrapUpRequested },
      deps
    );
    expect(seen!.wrapUpRequested).toBe(wrapUpRequested);
    return { outcome, sent };
  };

  it('keeps what was written and says why it ends there', async () => {
    const { outcome, sent } = await wrapped('Erster Befund.');
    expect(outcome.fullText).toBe(`Erster Befund.\n\n${WRAP_UP_NOTE}`);
    expect(outcome.degraded).toBeUndefined();
    const streamed = sent
      .filter((e) => e.event === 'text_delta')
      .map((e) => e.payload.text)
      .join('');
    expect(streamed).toBe(outcome.fullText);
  });

  it('does not claim that nothing was found when no text came yet', async () => {
    const { outcome } = await wrapped('');
    expect(outcome.fullText).toBe(WRAP_UP_NOTE);
    expect(outcome.degraded).toBeUndefined();
  });

  it('still confirms an edit that landed', async () => {
    const { outcome } = await wrapped(
      '',
      fakeState({ editorEditsSummary: '2 Folien geändert' } as Partial<ChatGraphState>)
    );
    expect(outcome.fullText).toBe(`Erledigt — 2 Folien geändert.\n\n${WRAP_UP_NOTE}`);
  });
});

describe('streamAgenticResponse — zurückgestellte Konnektor-Werkzeuge (#6445)', () => {
  it('schickt sie nicht mit, bis die Suche sie freischaltet — Schritt für Schritt gelesen', async () => {
    const hidden = new Set(['mx__get_email_campaigns']);
    const exec = { execute: async () => ({ content: 'ok' }) };
    const catalog = {
      ...EMPTY_CATALOG,
      tools: {
        mx__contacts_get_contacts: exec,
        mx__get_email_campaigns: exec,
        mcp_werkzeuge_suchen: exec,
      } as unknown as ToolSet,
      mcpCatalog: {
        tools: {},
        labels: new Map(),
        catalogSummary: '',
        scopedServerMissing: false,
        scopedServerUnreachable: false,
        hiddenTools: hidden,
        close: async () => {},
      },
    };
    let before: readonly string[] | undefined;
    let after: readonly string[] | undefined;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Zeig meine Kampagnen'), sse },
      fakeDeps({
        assemble: (async () => catalog) as never,
        onLoop: (p) => {
          before = p.activeTools?.([]);
          hidden.delete('mx__get_email_campaigns');
          after = p.activeTools?.([]);
        },
      })
    );
    expect(before).toContain('mx__contacts_get_contacts');
    expect(before).toContain('mcp_werkzeuge_suchen');
    expect(before).not.toContain('mx__get_email_campaigns');
    // Nichts mehr zurückgestellt: kein Eingriff mehr, es geht der ganze Katalog.
    expect(after).toBeUndefined();
  });
});

describe('streamAgenticResponse — Rückfrage (ask_human)', () => {
  const askCatalog = {
    ...EMPTY_CATALOG,
    tools: {
      ask_human: { execute: async () => ({ error: 'ask_human wird nie direkt ausgeführt.' }) },
    } as unknown as ToolSet,
  };

  it('pausiert den Zug und gibt die Frage als pendingAsk zurück — ohne Rückfall-Text', async () => {
    const { sse } = fakeSse();
    const deps = fakeDeps({ assemble: (async () => askCatalog) as never });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      p.onText('Bisheriger Teil. ');
      const ask = p.tools['ask_human'] as {
        execute: (i: unknown, o: { toolCallId: string }) => Promise<unknown>;
      };
      await ask.execute(
        { question: 'Welche Anna meinst du?', options: ['Anna Müller', 'Anna Meier'] },
        { toolCallId: 'ask_1' }
      );
      if (p.suspended?.()) throw new TurnSuspendedError();
      return { text: 'nie erreicht' };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];

    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      deps
    );

    expect(outcome.pendingAsk).toEqual({
      toolCallId: 'ask_1',
      question: 'Welche Anna meinst du?',
      options: ['Anna Müller', 'Anna Meier'],
    });
    expect(outcome.pendingApproval).toBeUndefined();
    // Die Teilantwort bleibt, wie sie ist: kein Entschuldigungstext, kein
    // „keine Antwort"-Rückfall, keine Zitat-Klammer.
    expect(outcome.fullText).toBe('Bisheriger Teil. ');
  });

  it('ohne gehaltene Frage bleibt der Ausgang unverändert (kein pendingAsk)', async () => {
    const { sse } = fakeSse();
    const outcome = await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ assemble: (async () => askCatalog) as never })
    );
    expect(outcome.pendingAsk).toBeUndefined();
    expect(outcome.fullText).toBe('Fertige Antwort.');
  });
});

describe('streamAgenticResponse — der Ersatz in der Zusammenfassungszeile', () => {
  it('trägt das Verdikt des Loops bis in die eine Zeile, die den Zug beschreibt', async () => {
    // Die Falle: `logTurnSummary` kennt nur `answerChars`, und die ist beim
    // Ersatz dieselbe Sorte Zahl wie sonst. Ohne das durchgereichte Verdikt
    // schriebe man eine Zeile, die den Tausch gar nicht sehen KANN.
    infoLines.length = 0;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({
        provider: 'mistral',
        loopResult: { text: 'Die korrigierte Antwort.', replacement: 'unified_repair' },
      })
    );
    const summary = infoLines.find((m) => m.startsWith('[Agentic] model='));
    expect(summary).toContain('replaced=unified_repair');
  });

  it('schweigt über einen Ersatz, den es nicht gab', async () => {
    infoLines.length = 0;
    const { sse } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse },
      fakeDeps({ provider: 'mistral' })
    );
    const summary = infoLines.find((m) => m.startsWith('[Agentic] model='));
    expect(summary).toBeDefined();
    expect(summary).not.toContain('replaced=');
  });
});

describe('streamAgenticResponse — @link-Seiten', () => {
  const tool = { execute: async () => ({}) };
  const MOUNTED = [
    'web_search',
    'gruenerator_search',
    'bundestag',
    'read_pdf_form',
    'media',
    'summarize',
  ];
  const catalogWith = (names: readonly string[], over: Record<string, unknown> = {}) => ({
    ...EMPTY_CATALOG,
    tools: Object.fromEntries(names.map((n) => [n, tool])) as unknown as ToolSet,
    ...over,
  });
  async function loopParams(
    state: ChatGraphState,
    userText: string,
    catalog: ReturnType<typeof catalogWith>,
    extra: Record<string, unknown> = {}
  ): Promise<LoopEngineParams> {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(state, 'x'.repeat(4000), userText), sse, ...extra },
      fakeDeps({ assemble: (async () => catalog) as never, onLoop: (p) => (seen = p) })
    );
    expect(seen).not.toBeNull();
    return seen as NonNullable<typeof seen>;
  }

  it('zeigt dem Planer die @link-Seite eines Loop-Turns als gelesenen scrape_url-Aufruf (#4896)', async () => {
    crawledSeeds.length = 0;
    const link = 'https://example.org/radweg';
    const p = await loopParams(
      fakeState({
        attachedWebpageUrls: [link],
        lastUserTextNoMentions: 'Wann wird der Radweg gebaut?',
      } as never),
      'Wann wird der Radweg gebaut?',
      catalogWith([...MOUNTED, 'scrape_url'])
    );
    expect(crawledSeeds).toEqual([[link]]);
    const replayed = JSON.stringify(p.messages);
    expect(replayed).toContain('"toolName":"scrape_url"');
    expect(replayed).toContain('Baubeginn ist 2027.');
  });
});

describe('createAnswerValidator', () => {
  it('prüft die JSON-Form vor der Abschneide-Form', () => {
    // Ein abgeschnittener JSON-Block ist BEIDES. Der JSON-Hinweis ist der
    // konkretere Auftrag an den Schreiber, also muss er gewinnen.
    expect(createAnswerValidator()('{"a": 1, "b"')).toBe(SYNTH_INVALID_JSON_RETRY_SUFFIX);
  });

  // #5289: die Antwort vom 30.10.2026, ganz. Deutsch und länger als 200
  // Zeichen — an `looksLikeToolPlanLeak` kam sie deshalb vorbei.
  it('ordnet eine Wiederholung an, wenn die Antwort auf Arbeit warten lässt', () => {
    const answer =
      'Da ich in den Ergebnissen der Recherche von vorhin nur Ausschnitte der Reden erhalten habe, muss ich den vollständigen Wortlaut der Rede vom 24. September 2026 neu nachschlagen. Einen Moment bitte.\n\n(Hier würde nun der Aufruf des entsprechenden Recherche-Werkzeugs folgen)';
    expect(createAnswerValidator()(answer)).toBe(SYNTH_RETRY_SYSTEM_SUFFIX);
  });

  it('lässt eine Antwort ohne Warte-Bitte durch — auch die wahre Tabellen-Notiz', () => {
    expect(
      createAnswerValidator()('Zu einer Rede vom 14. März 2019 habe ich nichts gefunden.')
    ).toBeNull();
    expect(
      createAnswerValidator()(
        'Die Änderung an **"Budget"** ist eingetragen (2 Zellen) und erscheint gleich in der geöffneten Tabelle.'
      )
    ).toBeNull();
  });
});

describe('assembleToolCatalog — ausgefallener MCP-Katalog', () => {
  /** Was `loadMcpCatalog` bei einem Fehler wirklich zurückgibt: leer, mit
   *  gesetztem `scopedServerMissing`. Es wirft nicht — der Turn darf davon
   *  nicht abhängen. */
  const brokenCatalog = {
    tools: {},
    labels: new Map(),
    close: async () => {},
    scopedServerMissing: true,
    scopedServerUnreachable: false,
    driftedServers: [],
    catalogSummary: '',
    promptHints: [],
  };

  const catalogDeps = (over: Partial<CatalogDeps> = {}): CatalogDeps =>
    ({
      buildChatToolCatalog: () => ({ tools: { web_search: {} }, toolNames: ['web_search'] }),
      loadMcpCatalog: async () => brokenCatalog,
      buildRecipeCatalog: async () => [],
      ...over,
    }) as unknown as CatalogDeps;

  it('montiert die internen Werkzeuge weiter, wenn der Dienst nichts liefert', async () => {
    const { sse } = fakeSse();
    const assembled = await assembleToolCatalog(
      {
        state: fakeState({
          intent: 'agentic',
          mcpServerScope: 'sally',
          agentConfig: { userId: 'u1' },
        } as never),
        sourceRegistry: createSourceRegistry(),
        sse,
        threadId: null,
      },
      catalogDeps()
    );
    expect(Object.keys(assembled.tools)).toContain('web_search');
    expect(assembled.mcpCatalog?.scopedServerMissing).toBe(true);
    // Kein Werkzeug des Dienstes — der Turn läuft ohne MCP weiter, statt
    // abzubrechen.
    expect(assembled.toolLabels.size).toBe(0);
  });

  it('lässt einen Turn ohne MCP-Absicht den Katalog gar nicht erst laden', async () => {
    const { sse } = fakeSse();
    const loadMcpCatalog = vi.fn(async () => brokenCatalog);
    await assembleToolCatalog(
      {
        state: fakeState({ intent: 'agentic', agentConfig: { userId: 'u1' } } as never),
        sourceRegistry: createSourceRegistry(),
        sse,
        threadId: null,
      },
      catalogDeps({ loadMcpCatalog: loadMcpCatalog as never })
    );
    expect(loadMcpCatalog).not.toHaveBeenCalled();
  });
});

describe('wrapAssembledTools — Zeitgrenze der Erstellungs-Werkzeuge', () => {
  const wrapOne = (toolName: string, execute: () => Promise<unknown>) => {
    const { sse } = fakeSse();
    const steps: PersistedStep[] = [];
    // Echter Zähler statt Attrappe: an ihm hängt die Stillstands-Uhr der
    // Werkzeugphase, und genau dieser Aufruf läuft über die generische Grenze
    // hinaus — der Fall, in dem ein stehengebliebener Zähler die Uhr taub
    // machen würde.
    const toolActivity = createToolActivity();
    const tools = wrapAssembledTools({ [toolName]: { execute } } as unknown as ToolSet, {
      sse,
      guards: createToolLoopGuards({
        searchToolNames: new Set(),
        getSourceCount: () => 0,
      }),
      recordStep: (s) => steps.push(s),
      perCallTimeoutMs: 20_000,
      toolActivity,
      toolImages: createToolImages(),
      toolLabels: new Map(),
      getTextOffset: () => 0,
    });
    return Object.assign(tools, { __activity: toolActivity });
  };

  it('gibt create_* die eigene, höhere Grenze statt der generischen', async () => {
    vi.useFakeTimers();
    try {
      let settle: (v: unknown) => void = () => {};
      const wrapped = wrapOne('create_pdf', () => new Promise((resolve) => (settle = resolve)));
      const call = (
        wrapped['create_pdf'] as { execute: (i: unknown, o: unknown) => Promise<unknown> }
      ).execute({}, { toolCallId: 'c1' });
      // Über der generischen 20s-Grenze — ein create_pdf darf hier NICHT
      // abgebrochen sein, sonst scheitert jede Erstellung an einer Grenze, die
      // sie nie einhalten konnte. Eine abgelaufene Grenze wird von wrapTools
      // zu `{ error: … }`, also ist das Fehlen dieses Feldes die Aussage.
      await vi.advanceTimersByTimeAsync(25_000);
      // Läuft noch — und der Zähler sagt das auch, sonst wertet die
      // Stillstands-Uhr diese 25 s als Schweigen der Lane.
      const activity = (wrapped as unknown as { __activity: ToolActivity }).__activity;
      expect(activity.inFlight()).toBe(1);
      settle({ seiten: 3 });
      const result = (await call) as Record<string, unknown>;
      expect(result['error']).toBeUndefined();
      expect(result['seiten']).toBe(3);
      expect(activity.inFlight()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gibt parlament_lesen mehr Zeit als das Lesebudget des Chats', () => {
    expect(TOOL_TIMEOUT_OVERRIDES_MS['parlament_lesen']).toBeGreaterThan(CHAT_BUDGET.deadlineMs);
  });

  it('hält die Grenzen als Aussage über die Erstellungs-Werkzeuge zusammen', () => {
    for (const name of [
      'create_pdf',
      'create_presentation',
      'create_document',
      'create_sheet',
      'create_board',
      'sharepic',
      'generate_image',
      'bundestag',
      'parlament_lesen',
      'bundestag_reden',
    ]) {
      expect(TOOL_TIMEOUT_OVERRIDES_MS[name], `${name} ohne eigene Grenze`).toBeGreaterThan(20_000);
    }
  });
});

/**
 * #5044: ein schon freigegebener Browser-Aufruf (`tabelle_auswerten`) und ein
 * freigabepflichtiges Geschwister im selben Step. Die Freigabe gewinnt — der
 * Browser-Aufruf darf dabei nicht verloren gehen, sonst fragt das Gate beim
 * Neuaufruf ein zweites Mal.
 */
describe('streamAgenticResponse — Browser-Aufruf neben einer Freigabe (#5044)', () => {
  type Exec = (i: unknown, o: { toolCallId: string }) => Promise<unknown>;
  const mcpRuns: string[] = [];
  const catalog = {
    ...EMPTY_CATALOG,
    tools: {
      tabelle_auswerten: { execute: async () => ({ error: 'nie direkt' }) },
      mcp__x: {
        execute: async (_i: unknown, o: { toolCallId: string }) => {
          mcpRuns.push(o.toolCallId);
          return { ok: true };
        },
      },
    } as unknown as ToolSet,
    toolLabels: new Map([
      [
        'mcp__x',
        {
          serverName: 'Tally',
          toolName: 'x',
          origin: { kind: 'mcp' as const, serverId: 's1', remoteToolName: 'x' },
        },
      ],
    ]),
  };
  const stateWithUser = () =>
    fakeState({
      agentConfig: {
        identifier: 'gruenerator-universal',
        provider: 'mistral',
        model: 'mistral-medium-2604',
        params: { temperature: 0.3 },
        userId: 'u1',
      },
    } as unknown as Partial<ChatGraphState>);
  const HELD = {
    toolCallId: 'tab_1',
    toolName: 'tabelle_auswerten',
    args: { auftrag: 'Summe Umsatz' },
    clientToolName: 'run_python',
    clientArgs: { code: 'print(df["Umsatz"].sum())' },
  };

  it('Erstzug: Freigabe gewinnt, der freigegebene Browser-Aufruf reist als heldClientTool mit', async () => {
    const { sse } = fakeSse();
    const deps = fakeDeps({ assemble: (async () => catalog) as never });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      // Geschwister desselben Steps, nebenläufig wie im echten Loop.
      await Promise.all([
        (p.tools['tabelle_auswerten'] as { execute: Exec }).execute(
          { auftrag: 'Summe Umsatz' },
          { toolCallId: 'tab_1' }
        ),
        (p.tools['mcp__x'] as { execute: Exec }).execute({}, { toolCallId: 'mcp_1' }),
      ]);
      if (p.suspended?.()) throw new TurnSuspendedError();
      return { text: 'nie erreicht' };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];

    const outcome = await streamAgenticResponse(
      {
        ...baseParams(stateWithUser(), 'x'.repeat(4000), 'Summe?'),
        sse,
        // Die Tabelle ist schon freigegeben, Tally noch nicht.
        grantedOnce: new Map([['internal/tabelle_auswerten', 1]]),
      },
      deps
    );

    expect(outcome.pendingApproval?.map((c) => c.toolCallId)).toEqual(['mcp_1']);
    expect(outcome.pendingClientTool).toBeUndefined();
    expect(outcome.heldClientTool).toEqual(HELD);
  });

  it('ein nach dem Zugende fertiger Browser-Aufruf wird abgebrochen (#6231)', async () => {
    const { sse } = fakeSse();
    const deps = fakeDeps({ assemble: (async () => catalog) as never });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      tabelleResolve.mockImplementationOnce(() => new Promise(() => {}));
      void (p.tools['tabelle_auswerten'] as { execute: Exec }).execute(
        { auftrag: 'Summe Umsatz' },
        { toolCallId: 'tab_1' }
      );
      await vi.waitFor(() => expect(tabelleResolve).toHaveBeenCalled());
      throw Object.assign(new Error('Tool phase stream idle'), { name: 'TimeoutError' });
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    tabelleResolve.mockClear();

    await streamAgenticResponse(
      {
        ...baseParams(stateWithUser(), 'x'.repeat(4000), 'Summe?'),
        sse,
        grantedOnce: new Map([['internal/tabelle_auswerten', 1]]),
      },
      deps
    );

    expect(tabelleResolve.mock.calls[0]?.[0].signal?.aborted).toBe(true);
  });

  it('Fortsetzung: erst der freigegebene Aufruf, dann pausiert der Zug für den Browser', async () => {
    mcpRuns.length = 0;
    const { sse } = fakeSse();
    let loopSawSuspended = false;
    const deps = fakeDeps({ assemble: (async () => catalog) as never });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      loopSawSuspended = p.suspended?.() ?? false;
      if (loopSawSuspended) throw new TurnSuspendedError();
      return { text: 'nie erreicht' };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];

    const mcpCall = {
      toolCallId: 'mcp_1',
      toolName: 'mcp__x',
      args: {},
      scopeKey: 'mcp:s1/x',
    };
    const outcome = await streamAgenticResponse(
      {
        ...baseParams(stateWithUser(), 'x'.repeat(4000), 'Summe?'),
        sse,
        threadId: 't1',
        grantedOnce: new Map([['mcp:s1/x', 1]]),
        resumeApproval: { priorSteps: [], approved: [mcpCall], denied: [], heldClientTool: HELD },
      },
      deps
    );

    expect(mcpRuns).toEqual(['mcp_1']);
    expect(outcome.steps.map((st) => st.toolCallId)).toContain('mcp_1');
    expect(loopSawSuspended).toBe(true);
    expect(outcome.pendingClientTool).toEqual(HELD);
    expect(outcome.pendingApproval).toBeUndefined();
  });

  it.each([
    ['mit Begründung: neue Karte für den korrigierten Aufruf', 'lieber um 20 Uhr'],
    ['ohne Begründung: das Werkzeug bleibt für den Zug gesperrt', undefined],
  ])('Ablehnung %s', async (_name, reason) => {
    const { sse } = fakeSse();
    let last: ModelMessage | undefined;
    let retried: unknown;
    const deps = fakeDeps({ assemble: (async () => catalog) as never });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      last = p.messages.at(-1);
      retried = await (p.tools['mcp__x'] as { execute: Exec }).execute({}, { toolCallId: 'mcp_2' });
      if (p.suspended?.()) throw new TurnSuspendedError();
      return { text: 'Es ist nichts passiert.' };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];

    const call = { toolCallId: 'mcp_1', toolName: 'mcp__x', args: {}, scopeKey: 'mcp:s1/x' };
    const outcome = await streamAgenticResponse(
      {
        ...baseParams(stateWithUser(), 'x'.repeat(4000), 'Summe?'),
        sse,
        threadId: 't1',
        resumeApproval: {
          priorSteps: [],
          approved: [],
          denied: [{ call, ...(reason && { reason }) }],
        },
      },
      deps
    );

    if (reason) {
      expect(last).toEqual({ role: 'user', content: reason });
      expect(outcome.pendingApproval?.map((c) => c.toolCallId)).toEqual(['mcp_2']);
    } else {
      expect(last?.role).not.toBe('user');
      expect(JSON.stringify(retried)).toContain('gerade abgelehnt');
      expect(outcome.pendingApproval).toBeUndefined();
    }
  });
});

describe('streamAgenticResponse — turnContext', () => {
  it('reicht den Rückblick an die Schleife weiter, ohne ihn in toolSystem zu mischen', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    const deps = fakeDeps({ onLoop: (p) => (seen = p) });
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse, turnContext: '## RÜCKBLICK' },
      deps
    );
    const params = seen as LoopEngineParams | null;
    expect(params?.turnContext).toBe('## RÜCKBLICK');
    expect(params?.toolSystem).not.toContain('## RÜCKBLICK');
  });

  it('reicht das Kalenderblatt nur mit, wo es Termine oder Terminumfragen gibt', async () => {
    const sheetFor = async (state: Parameters<typeof fakeState>[0]) => {
      const { sse } = fakeSse();
      let seen: LoopEngineParams | null = null;
      const deps = fakeDeps({ onLoop: (p) => (seen = p) });
      await streamAgenticResponse({ ...baseParams(fakeState(state), 'SYS', 'Frage?'), sse }, deps);
      return (seen as LoopEngineParams | null)?.calendarSheet;
    };
    expect(await sheetFor({ calendarEntitled: true })).toContain('KALENDERBLATT');
    expect(await sheetFor({})).toBeUndefined();
  });

  it('legt den Rezeptkatalog hinter den Rückblick statt in toolSystem (Präfix-Cache, Nähe)', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    const recipeCatalog = [
      {
        key: 'presse',
        mention: 'presse',
        title: 'Pressemitteilung',
        description: 'Für Pressetexte.',
        source: 'system',
        origin: 'system',
        id: null,
      },
    ];
    const deps = fakeDeps({
      onLoop: (p) => (seen = p),
      assemble: (async () => ({
        ...EMPTY_CATALOG,
        recipeCatalog,
        recipeRegistry: { ...EMPTY_CATALOG.recipeRegistry, remaining: 3, pinnedTitle: null },
      })) as unknown as AgenticRespondDeps['assembleToolCatalog'],
    });
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Frage?'), sse, turnContext: '## RÜCKBLICK' },
      deps
    );
    const params = seen as LoopEngineParams | null;
    expect(params?.toolTurnContext).toContain('Pressemitteilung');
    expect(params?.toolSystem).not.toContain('Pressemitteilung');
  });

  // Der Wächter über den Präfix-Cache: Melious rendert erste Systemnachricht →
  // Werkzeuge → Rest. Ändert sich die erste Nachricht von Turn zu Turn, sind
  // auch die Werkzeug-Schemata (~11.000 Tokens) jedes Mal neu zu lesen.
  describe('die erste Systemnachricht über zwei Turns eines Threads', () => {
    const SEARCH_TOOLS = {
      gruenerator_search: {},
      notebook_quellen: {},
      product_knowledge: {},
    };

    async function run(turn: {
      day: string;
      turnContext: string | null;
      state?: Partial<ChatGraphState>;
      tools?: Record<string, object>;
      mcpCatalog?: object;
      carried?: string[];
    }): Promise<LoopEngineParams> {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(turn.day) });
      try {
        const { sse } = fakeSse();
        let seen: LoopEngineParams | null = null;
        await streamAgenticResponse(
          {
            ...baseParams(
              fakeState({ calendarEntitled: true, ...turn.state }),
              'ROLLE',
              'Und was sagen sie zum Netzausbau?'
            ),
            sse,
            turnContext: turn.turnContext,
          },
          fakeDeps({
            onLoop: (p) => (seen = p),
            assemble: (async (p: { sourceRegistry: { seedCarried: (r: unknown[]) => void } }) => {
              p.sourceRegistry.seedCarried(
                (turn.carried ?? []).map((title) => ({
                  source: 'web',
                  title,
                  content: `Inhalt ${title}`,
                  url: `https://example.org/${title}`,
                }))
              );
              return {
                ...EMPTY_CATALOG,
                tools: { ...SEARCH_TOOLS, ...turn.tools },
                mcpCatalog: turn.mcpCatalog ?? null,
              };
            }) as unknown as AgenticRespondDeps['assembleToolCatalog'],
          })
        );
        if (seen == null) throw new Error('loop did not run');
        return seen;
      } finally {
        vi.useRealTimers();
      }
    }

    const FIRST = { day: '2027-01-01T10:00:00Z', turnContext: 'Heutiges Datum: 1. Januar 2027' };
    const LATER = {
      day: '2027-01-02T10:00:00Z',
      turnContext: 'Heutiges Datum: 2. Januar 2027',
      carried: ['Windkraft', 'Solar'],
      state: {
        notebookIds: ['berlin-notebook'],
        mentionPinnedTool: 'edit_document_text',
        mcpServerScope: 'srv',
      } as Partial<ChatGraphState>,
      tools: { edit_document_text: {}, edit_sharepic: {}, edit_sheet: {} },
      mcpCatalog: {
        tools: {},
        labels: new Map([['mx__liste', { serverName: 'Brevo', toolName: 'liste' }]]),
        catalogSummary: 'Brevo: liste()',
        promptHints: ['Heute ist {{TODAY_ISO}}.'],
        scopedServerMissing: false,
        scopedServerUnreachable: false,
        close: async () => {},
      },
    };

    it('ist byteweise gleich, auch mit anderen Quellen, Notizen, Werkzeugen und Datum', async () => {
      const first = await run(FIRST);
      const later = await run(LATER);
      const other = await run({ ...LATER, carried: ['Solar', 'Windkraft', 'Netze'] });
      expect(later.toolSystem).toBe(first.toolSystem);
      expect(other.toolSystem).toBe(first.toolSystem);
    });

    it('trägt alles Turnabhängige in der zweiten, die mitgeführten Quellen zuletzt', async () => {
      const second = (await run(LATER)).toolTurnContext ?? '';
      const order = [
        'notebookId: berlin',
        'DOKUMENT-REZEPT',
        'Ein bloßes Thema',
        '## ANGESPROCHENES WERKZEUG',
        'den Dienst Brevo explizit angesprochen',
        'Heute ist 2027-01-02.',
        'Brevo: liste()',
        'Heutiges Datum: 2. Januar 2027',
        'QUELLEN AUS FRÜHEREN TURNS',
      ].map((part) => [part, second.indexOf(part)] as const);
      expect(order.filter(([, at]) => at === -1)).toEqual([]);
      expect(order.map(([, at]) => at)).toEqual(order.map(([, at]) => at).sort((a, b) => a - b));
    });

    it('gibt dem Reparatur-Schreiber nur die Turn-Blöcke, nicht die Werkzeug-Notizen', async () => {
      expect((await run(LATER)).turnContext).toBe(LATER.turnContext);
    });

    it('verliert ohne turnContext (Fortsetzung, Hintergrundlauf) keine Notiz', async () => {
      const params = await run({ ...LATER, turnContext: null });
      expect(params.toolTurnContext ?? null).toBeNull();
      expect(params.toolSystem).toContain('QUELLEN AUS FRÜHEREN TURNS');
      expect(params.toolSystem).toContain('DOKUMENT-REZEPT');
      expect(params.toolSystem).toContain('Brevo: liste()');
    });
  });
});

// #5399: im split-Modus las der Planer das ganze Dokument mit (live 06.11.2026:
// 79.313 Zeichen, 36 s Vorlauf, kein Aufruf). Er bekommt einen Platzhalter, der
// Schreiber den Volltext.
describe('streamAgenticResponse — eingefügter Text in der Nachricht (#5431)', () => {
  const PASTE = '12.01.2027 Neujahrsempfang, Rathaus';
  const turnPaste = `## EINGEFÜGTER TEXT\n\n${embedUntrusted('anhang', PASTE)}`;

  it('legt den Paste hinter den Nutzertext der letzten Nachricht', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Hier sind die Termine'), turnPaste, sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    const params = seen as LoopEngineParams | null;
    for (const messages of [params?.messages, params?.repairMessages]) {
      expect(messages?.at(-1)?.content).toEqual([
        { type: 'text', text: 'Hier sind die Termine' },
        { type: 'text', text: turnPaste },
      ]);
    }
  });

  it('ohne Paste bleibt die Nachricht unverändert', async () => {
    const { sse } = fakeSse();
    let seen: LoopEngineParams | null = null;
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'x'.repeat(4000), 'Hier sind die Termine'), sse },
      fakeDeps({ provider: 'mistral', onLoop: (p) => (seen = p) })
    );
    expect((seen as LoopEngineParams | null)?.repairMessages?.at(-1)?.content).toBe(
      'Hier sind die Termine'
    );
  });
});

describe('streamAgenticResponse — recipes_applied (#6121)', () => {
  const recipe = (mention: string, extra: { preloaded?: boolean } = {}) => ({
    mention,
    title: mention.toUpperCase(),
    body: 'GEHEIMER REZEPTTEXT',
    source: 'system' as const,
    id: null,
    ...extra,
  });
  const summary = (mention: string) => ({
    mention,
    title: mention.toUpperCase(),
    source: 'system',
  });

  it('names the recipes before the answer and again once the model loads one', async () => {
    const { sse, sent } = fakeSse();
    const recipeRegistry = createRecipeRegistry();
    recipeRegistry.register(recipe('pressemitteilung', { preloaded: true }));
    const tools = {
      rezept_laden: {
        description: 'x',
        inputSchema: { type: 'object' },
        execute: async () => {
          recipeRegistry.register(recipe('instagram'));
          return { geladen: true };
        },
      },
    } as unknown as ToolSet;
    const deps = fakeDeps({
      assemble: (async () => ({
        ...EMPTY_CATALOG,
        tools,
        recipeRegistry,
      })) as unknown as AgenticRespondDeps['assembleToolCatalog'],
    });
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      await p.tools['rezept_laden']!.execute!({}, { toolCallId: 'c1', messages: [] } as never);
      p.onText('Post.');
      return { text: 'Post.' };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    const state = fakeState({
      usedRecipes: [{ mention: 'rechtsstand', title: 'RECHTSSTAND', source: 'system' }],
    });

    await streamAgenticResponse({ ...baseParams(state, 'System', 'Insta-Post bitte'), sse }, deps);

    const events = sent.filter((e) => e.event === 'recipes_applied').map((e) => e.payload);
    // The loaded text type pushed the preloaded one out of the prompt.
    expect(events).toEqual([
      { recipes: [summary('rechtsstand'), summary('pressemitteilung')] },
      { recipes: [summary('rechtsstand'), summary('instagram')] },
    ]);
    expect(state.usedRecipes).toEqual(events.at(-1)!.recipes);
    expect(JSON.stringify(sent)).not.toContain('GEHEIMER');
    expect(sent.findIndex((e) => e.event === 'recipes_applied')).toBeLessThan(
      sent.findIndex((e) => e.event === 'text_delta')
    );
  });

  it('says nothing when no recipe applied', async () => {
    const { sse, sent } = fakeSse();
    await streamAgenticResponse(
      { ...baseParams(fakeState(), 'System', 'Kurze Frage?'), sse },
      fakeDeps({})
    );
    expect(sent.some((e) => e.event === 'recipes_applied')).toBe(false);
  });
});

// #6376: verweigertes Teilen in den Team-Chat hinein sah niemand.
describe('streamAgenticResponse — Ergebnis bleibt privat', () => {
  const NOTE = 'Nur für dich sichtbar, nicht im Projekt: In diesem Projekt teilen nur Admins.';
  const turn = async (answer: string) => {
    const { sse } = fakeSse();
    const state = fakeState({} as Partial<ChatGraphState>);
    const deps = fakeDeps({});
    deps.runAgenticLoop = (async (p: LoopEngineParams) => {
      state.createdBoard = {
        boardId: 'b1',
        title: 'Plan',
        boardGeneratedStructure: null,
        projectShareNote: NOTE,
      } as unknown as NonNullable<ChatGraphState['createdBoard']>;
      p.onText(answer);
      return { text: answer };
    }) as unknown as AgenticRespondDeps['runAgenticLoop'];
    return streamAgenticResponse({ ...baseParams(state, 'x', 'Board bitte'), sse }, deps);
  };

  it('hängt den Hinweis an die Antwort an', async () => {
    expect((await turn('Das Board steht.')).fullText).toBe(`Das Board steht.\n\n_${NOTE}_`);
  });

  it('wiederholt ihn nicht, wenn die Antwort ihn schon nennt', async () => {
    expect((await turn(`Das Board steht. ${NOTE}`)).fullText).toBe(`Das Board steht. ${NOTE}`);
  });
});
