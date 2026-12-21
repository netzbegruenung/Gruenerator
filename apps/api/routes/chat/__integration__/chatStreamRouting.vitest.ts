/**
 * Routing inputs, degrade insurance, and the context window handed to pruning.
 *
 * The decision TABLE is not re-tested here — `agenticLoop/routing.vitest.ts`
 * covers it with 48 cases. What only the router can be asked is whether it
 * assembles the right inputs, whether its degrade insurance still fires, and
 * whether the answer path receives the messages it should.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/ai/execution/index.js', async () => {
  const { executeProviderStub } = await import('./harness/providerStub.js');
  return { executeProvider: executeProviderStub };
});

vi.mock('../../../database/services/PostgresService.js', async () => {
  const { postgresMock } = await import('./harness/mocks.js');
  return postgresMock();
});
vi.mock('../services/threadPersistenceService.js', async () => {
  return await import('./harness/fakeThreadStore.js');
});
vi.mock('../services/threadAccessService.js', async () => {
  const { threadAccessMock } = await import('./harness/mocks.js');
  return threadAccessMock();
});
vi.mock('../services/compactionService.js', async (orig) => {
  const { compactionMock } = await import('./harness/mocks.js');
  return compactionMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/attachmentPersistenceService.js', async (orig) => {
  const { attachmentPersistenceMock } = await import('./harness/mocks.js');
  return attachmentPersistenceMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pastChatRecallService.js', async (orig) => {
  const { pastChatRecallMock } = await import('./harness/mocks.js');
  return pastChatRecallMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/postResponseService.js', async (orig) => {
  const { postResponseMock } = await import('./harness/mocks.js');
  return postResponseMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pipelineStateStore.js', async () => {
  const { pipelineStateStoreMock } = await import('./harness/mocks.js');
  return pipelineStateStoreMock();
});
vi.mock('../services/sharepicEditService.js', async (orig) => {
  const { sharepicEditMock } = await import('./harness/mocks.js');
  return sharepicEditMock((await orig()) as Record<string, unknown>);
});
// The tree budget lives in Redis. Without it (CI) the reservation fails closed
// and @deepresearch falls back to a normal search, so the routing test would
// measure the machine instead of the route: book every run.
vi.mock('../services/deepResearchQuota.js', async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  reserveDeepResearch: async () => ({
    ok: true,
    status: {
      usedUnits: 0,
      limitUnits: null,
      remainingUnits: null,
      resetsAt: new Date('2026-12-22T00:00:00Z'),
      newsletterBonus: false,
      day: '2026-12-21',
    },
  }),
  releaseDeepResearch: async () => {},
}));
vi.mock('../services/agenticLoop/agenticRespondService.js', async (orig) => {
  const { fakeStreamAgenticResponse } = await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    streamAgenticResponse: fakeStreamAgenticResponse,
  };
});
vi.mock('../services/responseStreamingService.js', async (orig) => {
  const { fakeResolveModel, fakeStreamForResolution, fakeStreamWithFallback } =
    await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    resolveModel: fakeResolveModel,
    streamForResolution: fakeStreamForResolution,
    streamWithFallback: fakeStreamWithFallback,
  };
});

const { useChatApp } = await import('./harness/suite.js');
const { userTurn } = await import('./harness/testApp.js');
const { runTurn } = await import('./harness/trace.js');
const { pinChatEnv } = await import('./harness/env.js');
const { respond } = await import('./harness/respondScript.js');
const { resolveAutoSelection } = await import('../agents/autoPolicy.js');
const { DEEP_RESEARCH_UNAVAILABLE_ANSWER } = await import('../services/deepResearchQuota.js');

const suite = useChatApp();

/** A phrasing measured to demote into the agentic loop (heuristic search@0.82). */
const FACTUAL = 'Was ist die Position der Grünen zur Windkraft?';

describe('loop entry', () => {
  it('enters the loop and says so on the wire — both, never one', async () => {
    // The router reads the same `runAgentic` boolean twice: once to stamp
    // `intent.agentic` for the client, once to pick the branch. Asserting only
    // the flag would let a regression that sets it without taking the branch
    // pass; asserting only the call would miss the client being misinformed.
    const { trace } = await runTurn(suite.baseUrl(), { messages: [userTurn(FACTUAL)] });

    expect(trace.agentic).toBe(true);
    expect(respond.agenticCalls).toHaveLength(1);
    expect(respond.singlePassCalls).toHaveLength(0);
  });

  it('keeps the prose reasoning level for a poem that runs in the loop (D8b)', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Schreib ein Gedicht über Fahrräder')],
    });

    expect(trace.agentic).toBe(true);
    const finalState = respond.agenticCalls[0]?.finalState;
    expect(finalState?.intent).toBe('agentic');
    expect(finalState?.loopDemotedFromProse).toBe('produktion');
    expect(
      resolveAutoSelection({
        intent: finalState?.intent,
        demotedFromProse: finalState?.loopDemotedFromProse,
        complexity: finalState?.complexity,
      }).reasoning
    ).toBe('off');
  });

  it('never claims agentic on a turn that took the single-pass branch', async () => {
    const { trace } = await runTurn(suite.baseUrl(), { messages: [userTurn('Hallo!')] });

    expect(trace.agentic).toBe(false);
    expect(respond.agenticCalls).toHaveLength(0);
    expect(respond.singlePassCalls).toHaveLength(1);
  });

  /**
   * The word "recherchiere" used to route AWAY from the loop, and the intent
   * that promises the most retrieval delivered the least: measured live, 3
   * sources in 31s against 10 in 15s for the same question phrased without it.
   * `research` sits in AGENTIC_INTENTS now, and this asserts it through the REAL
   * set — the `decideRunAgentic` unit tests inject their own fixture, so they
   * cannot see it drift back out.
   */
  it('routes a prose research ask into the loop, not onto the deterministic path', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Recherchiere im Netz: wer war Marilyn Monroe')],
    });

    expect(trace.intent).toBe('research');
    expect(trace.agentic).toBe(true);
    expect(respond.agenticCalls).toHaveLength(1);
    expect(respond.singlePassCalls).toHaveLength(0);
  });

  /**
   * The other half, and the reason the change is safe: `@deepresearch` hands
   * the whole turn to the deep agent (`searchBranch.ts` → `runDeepAgentTurn`),
   * whose text is the answer. It sets `forcedTool`, which the gate keeps out of
   * the loop — so widening the intent set must not reach it.
   */
  it('hands a forced @deepresearch turn to the deep agent, outside the loop', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('@[Deep Research](tool:deepresearch) wer war Marilyn Monroe')],
    });

    expect(trace.intent).toBe('research');
    expect(trace.agentic).toBe(false);
    expect(respond.agenticCalls).toHaveLength(0);
    // The deep agent's text is served verbatim — no second, single-pass answer
    // over it. The harness runs no agent, so that text is the "unavailable" one.
    expect(respond.singlePassCalls).toHaveLength(0);
    expect(trace.fullText).toBe(DEEP_RESEARCH_UNAVAILABLE_ANSWER);
  });
});

// GELÖSCHT: „degrade insurance".
//
// Der Fall setzte `CHAT_AGENT_LOOP=false` und erwartete, dass der Router einen
// `agentic`-Intent auf einen laufbaren umbiegt. Mit ausgeschaltetem Schalter
// demotiert Tier 3.5 gar nicht mehr, und die zweite Quelle für `agentic` — der
// Auffangwert der LLM-Stufe — ist gelöscht. Innerhalb eines Requests kann der
// Intent also nicht mehr entstehen; erreichbar bleibt der Guard nur über eine
// wiederaufgenommene Konversation, die dieser Aufbau nicht herstellt. Der Guard
// steht weiter im Router und benennt seine fehlende Abdeckung dort.

describe('context window', () => {
  it('prunes against the resolved model window, not the pre-classifier default', async () => {
    // Documented in the router in prose: this MUST be resolved before pruning,
    // not just before compaction — `pruneMessages` physically drops the oldest
    // turns, so running it on the stale 32k default trimmed a 128k lane to
    // ~20k tokens. Only reachable through the router.
    // Large enough that an 8k window must actually drop turns — a history that
    // fits in both windows would make this test pass without pruning ever
    // running.
    const history = Array.from({ length: 24 }, (_, i) =>
      userTurn(
        `Frage ${i}: ${'Windkraft Ausbau in den Kommunen beschleunigen. '.repeat(300)}`,
        `m${i}`
      )
    );

    // „Und nun?" geht seit dem Loop-Standard in den Loop. Der Loop beschneidet
    // ebenfalls (`responseAgentic.ts`, gegen `turnContextWindow(modelId)`), aber
    // die Fenster-Attrappe dieses Harness (`respond.resolution`) treibt nur den
    // Einzeldurchlauf. Den erzeugt ein Zustand: ausgeschaltete Schleife.
    pinChatEnv({ CHAT_AGENT_LOOP: 'false' });
    respond.resolution = { contextWindow: 128_000 };
    const wide = await runTurn(suite.baseUrl(), {
      messages: [...history, userTurn('Und nun?', 'mz')],
    });
    expect(wide.trace.error).toBeNull();
    const wideMessages = respond.singlePassCalls.at(-1)?.messages as unknown[] | undefined;

    respond.reset();
    respond.resolution = { contextWindow: 8_000 };
    const narrow = await runTurn(suite.baseUrl(), {
      messages: [...history, userTurn('Und nun?', 'mz')],
    });
    expect(narrow.trace.error).toBeNull();
    const narrowMessages = respond.singlePassCalls.at(-1)?.messages as unknown[] | undefined;

    expect(wideMessages, 'single-pass path must have been taken').toBeDefined();
    expect(narrowMessages).toBeDefined();
    // The window has to actually reach pruning: a wide lane must keep strictly
    // more history than a narrow one for the same input.
    expect((wideMessages ?? []).length).toBeGreaterThan((narrowMessages ?? []).length);
    pinChatEnv();
  });
});

describe('editor surfaces', () => {
  /** Minimal live-board projection, the shape the boards sidebar serializes. */
  const openBoard = {
    id: 'b1e7c1a4-0000-4000-8000-000000000001',
    title: 'Kampagne',
    boardType: 'kanban' as const,
    fields: [
      { id: 'title', name: 'Titel', type: 'text' as const, typeOptions: {}, order: 0 },
      { id: 'status', name: 'Status', type: 'singleSelect' as const, typeOptions: {}, order: 1 },
    ],
    rows: [],
    views: [
      {
        id: 'v1',
        name: 'Kanban',
        layout: 'kanban' as const,
        groupByFieldId: 'status',
        filters: [],
        sorts: [],
        fieldSettings: [],
      },
    ],
    groupByFieldId: 'status',
    statusOptions: [{ id: 'todo', name: 'To-Do', color: 'blue' }],
    assignableMembers: [],
  };

  /**
   * The board sidebar's `currentBoard` has to reach the GRAPH STATE, not just
   * the raw body. It was read off `args.body` for the legacy trigger path and
   * never handed to `initializeChatState`, so `state.currentBoard` stayed null:
   * this fast-path never fired, and the loop's `edit_document` tool aborted
   * with "Es ist kein Board geöffnet" on every board edit.
   *
   * Asserted through the intent rather than the tool because only the
   * classifier reads `state.currentBoard` this early — a state that carries the
   * board cannot produce any other intent for this phrasing.
   */
  it('carries the open board into the classifier state', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Erstelle eine Aufgabe „Plakate bestellen" in To-Do')],
      agentId: 'gruenerator-boards-editor',
      enabledTools: { edit_current_board: true },
      currentBoard: openBoard,
    });

    expect(trace.intent).toBe('edit_current_board');
  });

  /** Minimal live-canvas projection, the shape the studio sidebar sends. */
  const openCanvas = {
    id: 'canvas-1',
    template: 'zitat',
    snapshot: {
      template: 'zitat',
      textFields: [{ field: 'quote', label: 'Zitat', value: 'Mehr Tempo beim Ausbau.' }],
      elementsSummary: [],
    },
    capabilities: { supportedOperations: ['set-text', 'set-color-scheme'] },
    text: 'Zitat: „Mehr Tempo beim Ausbau."',
  };

  /**
   * The studio sidebar's counterpart to the board case, and it has to be asked
   * differently: canvas turns have NO classifier fast-path (they carry no
   * `currentDocument` any more), so the observable fact is the routing plus the
   * state the loop is handed. Both halves matter — `editToolSurface` without a
   * `currentCanvas` in state is exactly the failure the board case documents
   * ("Es ist kein Sharepic geöffnet" on every edit).
   */
  it('routes an open sharepic into the loop with the canvas edit tool and its state', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Mach das Zitat schlagkräftiger')],
      agentId: 'gruenerator-sharepic-editor',
      enabledTools: { edit_current_canvas: true },
      currentCanvas: openCanvas,
    });

    expect(trace.agentic).toBe(true);
    expect(respond.agenticCalls).toHaveLength(1);
    const state = respond.agenticCalls[0]!.finalState;
    expect(state.editToolSurface).toBe('canvas');
    expect(state.currentCanvas).toEqual(openCanvas);
  });

  it('leaves the canvas surface without an edit tool when no sharepic is open', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Mach das Zitat schlagkräftiger')],
      agentId: 'gruenerator-sharepic-editor',
      enabledTools: { edit_current_canvas: true },
    });

    expect(trace.error).toBeNull();
    for (const call of respond.agenticCalls) {
      // Unset, not null: the router only ASSIGNS the field when a surface with
      // a tool path resolved (routingStage), so "no edit tool" reads as absent.
      expect(call.finalState.editToolSurface ?? null).toBeNull();
    }
  });

  /**
   * The docs sidebar, which since #3428 is a tool surface like the others: the
   * classifier stage that emitted `trigger_doc_edit` is gone, so a doc edit
   * that does not reach the loop with `edit_document` mounted does nothing at
   * all. Both halves are asserted for the same reason as the canvas case —
   * `editToolSurface` without a `currentDocument` in state is the failure the
   * board case documents ("Es ist kein Dokument geöffnet" on every edit).
   */
  it('routes an open document into the loop with the doc edit tool and its state', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Kürze den ersten Absatz')],
      agentId: 'gruenerator-docs-editor',
      enabledTools: { edit_current_doc: true },
      currentDocument: {
        id: 'doc-1',
        title: 'Antrag',
        markdown: '# Antrag\n\nEin langer erster Absatz über den Ausbau.',
        selectionText: null,
      },
    });

    expect(trace.agentic).toBe(true);
    expect(respond.agenticCalls).toHaveLength(1);
    const state = respond.agenticCalls[0]!.finalState;
    expect(state.editToolSurface).toBe('doc');
    expect(state.currentDocument?.id).toBe('doc-1');
  });

  it('keeps the same phrasing off the board path when no board is open', async () => {
    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn('Erstelle eine Aufgabe „Plakate bestellen" in To-Do')],
      agentId: 'gruenerator-boards-editor',
      enabledTools: { edit_current_board: true },
    });

    expect(trace.intent).not.toBe('edit_current_board');
  });
});

describe('fallback lane with a smaller window (#4198)', () => {
  /**
   * The primary's messages were pruned against the primary's window. A
   * fallback with a smaller one — mistral-medium-3.5 (262k) → gemma-4 (128k) —
   * must get the history pruned for ITS window, or Cortecs answers through
   * berget (first token after 50–80 s) or with a different model.
   */
  // Review #5391: der Prosa-Einzeldurchlauf ruft kein Werkzeug, ein behaupteter
  // Fehlschlag ist dort immer erfunden.
  it('strips an invented tool failure from a single-pass prose answer', async () => {
    respond.singlePassText =
      'Hallo! Der Aufruf zur Bilderstellung ist leider fehlgeschlagen. Wie kann ich dir helfen?';
    const { trace } = await runTurn(suite.baseUrl(), { messages: [userTurn('Hallo!')] });
    expect(trace.agentic).toBe(false);
    expect(trace.fullText).not.toContain('fehlgeschlagen');
    expect(trace.fullText).toContain('Wie kann ich dir helfen?');
  });

  it('re-prunes the single-pass history for the fallback lane', async () => {
    respond.resolution = { contextWindow: 262_144 };
    respond.singlePassText = null;
    respond.fallback = { modelName: 'gemma-4-31b-it', contextWindow: 16_000 };
    const long = 'Lange Antwort. '.repeat(4_000);

    await runTurn(
      suite.baseUrl(),
      {
        messages: [
          userTurn('Erste Frage', 'm1'),
          { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: long }] },
          userTurn('Hallo!', 'm3'),
        ],
      },
      // Both scripted lanes answer empty; the point is what each was SENT.
      { expectError: true }
    );

    expect(respond.singlePassCalls).toHaveLength(2);
    const texts = (i: number) =>
      JSON.stringify(respond.singlePassCalls[i]!.messages).includes('Lange Antwort.');
    expect(texts(0)).toBe(true);
    expect(texts(1)).toBe(false);
  });
});
