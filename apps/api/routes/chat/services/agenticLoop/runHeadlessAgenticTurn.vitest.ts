/**
 * Der headless Loop-Einstieg (#3221) — geprüft über injizierte Deps: was er an
 * `streamAgenticResponse` übergibt (Null-Sink, disableMcp, kein req, kein
 * Thread) und wie er den Ausgang mappt (degraded durchreichen, pendingApproval
 * defensiv als failed).
 */
import { describe, it, expect, vi } from 'vitest';

const { holdsPrivate } = vi.hoisted(() => ({ holdsPrivate: vi.fn(async () => true) }));
vi.mock('../privateTurn.js', () => ({ threadHoldsPrivateContent: holdsPrivate }));

import { runHeadlessAgenticTurn, type HeadlessTurnDeps } from './runHeadlessAgenticTurn.js';

import type { AgenticResponseOutcome } from './agenticRespondService.js';

function outcome(overrides: Partial<AgenticResponseOutcome> = {}): AgenticResponseOutcome {
  return {
    fullText: 'Ergebnis mit Quellen. ',
    steps: [],
    citations: [],
    sources: [],
    modelName: 'mistral-medium-2604',
    ...overrides,
  };
}

function makeDeps(opts: { outcome?: AgenticResponseOutcome; enabledTools?: string[] }): {
  deps: HeadlessTurnDeps;
  streamCalls: Array<Record<string, unknown>>;
} {
  const streamCalls: Array<Record<string, unknown>> = [];
  const deps: HeadlessTurnDeps = {
    prepareAgentState: vi.fn(async () => ({
      finalState: {
        intent: 'agentic',
        userLocale: 'de-DE',
        agentConfig: {
          identifier: 'gruenerator-universal',
          provider: 'mistral',
          model: 'mistral-medium-2604',
          params: { temperature: 0.3 },
          ...(opts.enabledTools ? { enabledTools: opts.enabledTools } : {}),
        },
      },
      userMessage: { role: 'user', content: 'Auftrag' },
    })) as unknown as HeadlessTurnDeps['prepareAgentState'],
    buildSystemMessage: vi.fn(async () => 'SYSTEM') as never,
    streamAgenticResponse: vi.fn(async (p: Record<string, unknown>) => {
      streamCalls.push(p);
      return opts.outcome ?? outcome();
    }) as unknown as HeadlessTurnDeps['streamAgenticResponse'],
  };
  return { deps, streamCalls };
}

const baseParams = {
  instruction: 'Fasse die Woche zusammen.',
  userId: 'user-1',
  userLocale: 'de-DE' as const,
  longForm: true,
  slotLabel: 'recurring-task-t1',
};

describe('runHeadlessAgenticTurn', () => {
  it('fährt den Loop ohne Leitung: Null-Sink, disableMcp, kein req, kein Thread', async () => {
    const { deps, streamCalls } = makeDeps({});
    const result = await runHeadlessAgenticTurn(baseParams, deps);

    const call = streamCalls[0]!;
    expect(call.disableMcp).toBe(true);
    expect(call.threadId).toBeNull();
    expect(call.toolHistory).toBeNull();
    expect(call).not.toHaveProperty('req');
    // Der Sink ist ein echter SSEWriter über einer stummen Response.
    expect(typeof (call.sse as { send: unknown }).send).toBe('function');
    expect((call.sse as { isEnded: () => boolean }).isEnded()).toBe(false);
    expect(call.requestId).toBe('recurring-task-t1');
    expect(call.systemMessage).toContain('DOKUMENT-MODUS');
    // Ohne Thread ist `ask_human` nicht montiert — das Modell muss das WISSEN,
    // sonst formuliert es die Rückfrage trotzdem und der Lauf endet als failed.
    expect(call.systemMessage).toContain('keine Rückfragen stellen');

    expect(result.degraded).toBe('none');
    expect(result.text).toBe('Ergebnis mit Quellen.');
  });

  it('hängt die Prüf-Rückmeldung als zweite User-Message an', async () => {
    const { deps, streamCalls } = makeDeps({});
    await runHeadlessAgenticTurn(
      { ...baseParams, feedback: { hint: 'Thema verfehlt', priorDraft: 'Alter Entwurf' } },
      deps
    );
    const messages = streamCalls[0]!.messages as Array<{ role: string; content: string }>;
    expect(messages).toHaveLength(2);
    expect(messages[1]!.content).toContain('Thema verfehlt');
    expect(messages[1]!.content).toContain('Alter Entwurf');
  });

  it('meldet, dass ein Werkzeug des Laufs private Inhalte gelesen hat', async () => {
    const { deps } = makeDeps({});
    deps.streamAgenticResponse = vi.fn(async (p: { finalState: { privateContent?: boolean } }) => {
      p.finalState.privateContent = true;
      return outcome();
    }) as unknown as HeadlessTurnDeps['streamAgenticResponse'];

    await expect(runHeadlessAgenticTurn(baseParams, deps)).resolves.toMatchObject({
      privateContent: true,
    });
  });

  it('reicht degraded durch', async () => {
    const { deps } = makeDeps({ outcome: outcome({ degraded: 'no_answer', fullText: '' }) });
    const result = await runHeadlessAgenticTurn(baseParams, deps);
    expect(result.degraded).toBe('no_answer');
  });

  it('wertet ein pendingApproval defensiv als failed — niemand wartet am Lauf', async () => {
    const { deps } = makeDeps({
      outcome: outcome({
        pendingApproval: [{ toolCallId: 'c1', toolName: 'mcp__x', args: {}, scopeKey: 'k' }],
      }),
    });
    const result = await runHeadlessAgenticTurn(baseParams, deps);
    expect(result.degraded).toBe('failed');
    expect(result.text).toBe('');
    expect(result.degradedReason).toContain('Freigabe');
  });

  it('nennt die Rückfrage im Grund — sonst kennt sie nur das Log', async () => {
    const { deps } = makeDeps({
      outcome: outcome({
        pendingAsk: { toolCallId: 'c1', question: 'Welcher Kreisverband?' },
      }),
    });
    const result = await runHeadlessAgenticTurn(baseParams, deps);

    expect(result.degraded).toBe('failed');
    expect(result.text).toBe('');
    expect(result.degradedReason).toContain('Welcher Kreisverband?');
  });

  it('nimmt nur das Gedächtnis aus dem Katalog — Lesewerkzeuge bleiben montiert', async () => {
    const { deps, streamCalls } = makeDeps({});
    await runHeadlessAgenticTurn(baseParams, deps);

    const enabled = (
      streamCalls[0]!.finalState as unknown as { enabledTools: Record<string, boolean> }
    ).enabledTools;
    expect(enabled.memory).toBe(false);
    // Ein zu grober Schnitt hätte auch die Leseaktionen dieser Werkzeuge
    // entfernt — der Lauf hätte dann still unvollständig geantwortet.
    for (const key of ['documents', 'notebooks', 'boards_tasks']) {
      expect(enabled[key], `${key} muss im Hintergrund lesbar bleiben`).not.toBe(false);
    }
  });

  it('lässt den Grund leer, wenn der Zug durchlief', async () => {
    const { deps } = makeDeps({});
    expect((await runHeadlessAgenticTurn(baseParams, deps)).degradedReason).toBeNull();
  });

  it('beschränkt die Suchfamilie nur bei gebundenem Agenten mit Picker-Auswahl', async () => {
    const bound = makeDeps({ enabledTools: ['search', 'web'] });
    await runHeadlessAgenticTurn({ ...baseParams, restrictToAgentTools: true }, bound.deps);
    expect(bound.streamCalls[0]!.searchToolKeys).toEqual(['search', 'web']);

    const universal = makeDeps({});
    await runHeadlessAgenticTurn({ ...baseParams, restrictToAgentTools: true }, universal.deps);
    expect(universal.streamCalls[0]!).not.toHaveProperty('searchToolKeys');

    const unrestricted = makeDeps({ enabledTools: ['search'] });
    await runHeadlessAgenticTurn({ ...baseParams, restrictToAgentTools: false }, unrestricted.deps);
    expect(unrestricted.streamCalls[0]!).not.toHaveProperty('searchToolKeys');
  });

  it('hängt den Karten-Kontext an die Aufgabe, nicht an den Systemprompt', async () => {
    const { deps, streamCalls } = makeDeps({});
    await runHeadlessAgenticTurn({ ...baseParams, contextBlock: 'Spalte: In Arbeit' }, deps);
    const call = streamCalls[0]!;
    const messages = call.messages as Array<{ role: string; content: string }>;
    expect(messages[0]!.content).toMatch(/^Fasse die Woche zusammen\.[\s\S]*Spalte: In Arbeit$/);
    expect(call.systemMessage).not.toContain('Spalte: In Arbeit');
  });

  it('setzt einen Verlauf vor die Anweisung und klassifiziert nur die Anweisung', async () => {
    const { deps, streamCalls } = makeDeps({});
    await runHeadlessAgenticTurn(
      {
        ...baseParams,
        history: {
          messages: [{ role: 'user', content: 'Lass Sport weg.' }],
          systemSuffix: 'ZUSAMMENFASSUNG',
          note: 'HINWEIS',
          threadId: 'th',
        },
      },
      deps
    );
    const call = streamCalls[0]!;
    expect(call.messages).toEqual([
      { role: 'user', content: 'Lass Sport weg.' },
      { role: 'user', content: 'Fasse die Woche zusammen.\n\nHINWEIS' },
    ]);
    expect(call.systemMessage).toMatch(/ZUSAMMENFASSUNG$/);
    expect(call.finalState).toMatchObject({ privateContent: true });
    expect(holdsPrivate).toHaveBeenCalledWith('th');
    expect(vi.mocked(deps.prepareAgentState).mock.calls[0]![0]).toBe('Fasse die Woche zusammen.');
  });

  it('nimmt einen übergebenen Zustand, ohne neu zu klassifizieren oder ihn zu verändern', async () => {
    const { deps, streamCalls } = makeDeps({});
    const prepared = await deps.prepareAgentState('x', 'de-DE');
    vi.mocked(deps.prepareAgentState).mockClear();
    prepared.finalState.enabledTools = { search: true };

    await runHeadlessAgenticTurn({ ...baseParams, prepared }, deps);
    await runHeadlessAgenticTurn({ ...baseParams, prepared }, deps);

    expect(deps.prepareAgentState).not.toHaveBeenCalled();
    expect(prepared.finalState.enabledTools).toEqual({ search: true });
    const state = streamCalls[1]!.finalState as { enabledTools: Record<string, boolean> };
    expect(state.enabledTools).toEqual({ search: true, memory: false });
  });
});
