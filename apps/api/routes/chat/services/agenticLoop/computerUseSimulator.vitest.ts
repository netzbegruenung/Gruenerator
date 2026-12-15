/**
 * K1–K3 des Implementierungsplans (Abnahmetests Computer-Use) auf Ebene des
 * simulierten Desktop-Executors + der Registry-Einträge — der Kalenderablauf
 * mit festen Modellantworten (Phase 0, Änderung 1).
 */
import { describe, expect, it, vi } from 'vitest';

import { COMPUTER_USE_MAX_CALLS, type ComputerUseRequest } from '@gruenerator/contracts';

import { browserActionClientTool } from '../../agents/computerUseClientTool.js';
import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { PersistedStep } from './types.js';
import { CALENDAR_TARGET_ID, ComputerUseSimulator, NEXT_WEEK_REF } from './computerUseSimulator.js';

// Pilot-Flag default AN für die bestehenden Tests; Kill-Switch-Test schaltet lokal aus.
process.env.COMPUTER_USE_BROWSER = 'true';

// Logger mocken (hoisted): K6 prüft, dass Element-Inhalte nie in Logs landen.
const logCalls = vi.hoisted(() => [] as string[]);
vi.mock('../../../../utils/logger.js', () => ({
  createLogger: () => ({
    info: (...a: unknown[]) => void logCalls.push(a.map(String).join(' ')),
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
  }),
}));

function makeRequest(runId: string): ComputerUseRequest {
  return {
    version: 1,
    runId,
    targets: [{ id: CALENDAR_TARGET_ID, kind: 'browser', actions: ['observe', 'click'] }],
  };
}

function makeState(runId: string): ChatGraphState {
  return {
    clientCanComputerUse: true,
    computerUse: makeRequest(runId),
  } as unknown as ChatGraphState;
}

async function resolveStep(
  runId: string,
  action: Record<string, unknown>,
  priorSteps: PersistedStep[] = []
) {
  return browserActionClientTool.resolve({
    threadId: 'thread-7',
    state: makeState(runId),
    args: action,
    priorSteps,
  });
}

/**
 * K6 (Datenfluss): ein markierter Prüfwert in der Beobachtung darf weder in
 * Logs noch im tool-result-Trace landen — das tool-result bekommt ihn fürs
 * Modell, der Log nur den Status.
 */
describe('K6 · Datenfluss: Prüfwert nicht in Logs', () => {
  it('toToolResult loggt nur Status, nie Element-Inhalte', async () => {
    logCalls.length = 0;
    const SECRET = 'PRUEF_MARKER_SUCHWORT';
    const out = await browserActionClientTool.toToolResult({
      threadId: 'thread-k6',
      stored: { clientArgs: {} } as never,
      result: {
        status: 'observed',
        targetId: 'calendar',
        snapshotId: 's9',
        elements: [{ ref: 'e1', role: 'heading', text: SECRET }],
      },
      sse: undefined as never,
      userId: 'u1',
    });
    // Der Prüfwert geht fürs Modell ins tool-result …
    expect(JSON.stringify(out.toolResult)).toContain(SECRET);
    // … aber in keinen Log-Aufruf.
    expect(logCalls.join('\n')).not.toContain(SECRET);
  });
});

describe('K1 · Normalfall: Kalender lesen, Woche wechseln, neue Überschrift', () => {
  it('genau ein Klick, neue Momentaufnahme mit 21.–27. Dezember', async () => {
    const sim = new ComputerUseSimulator();
    const runId = sim.startRun(makeRequest('run-4'));

    const observe = await resolveStep(runId, { action: 'observe', targetId: CALENDAR_TARGET_ID });
    expect('clientArgs' in observe).toBe(true);
    const r1 = sim.execute(
      runId,
      'step-1',
      'clientArgs' in observe ? observe.clientArgs.action : {}
    );
    expect(r1.status).toBe('observed');
    expect(r1.elements?.[0]?.text).toBe('14.–20. Dezember 2026');

    const click = await resolveStep(runId, {
      action: 'click',
      targetId: CALENDAR_TARGET_ID,
      snapshotId: r1.snapshotId,
      ref: NEXT_WEEK_REF,
    });
    expect('clientArgs' in click).toBe(true);
    const r2 = sim.execute(runId, 'step-2', 'clientArgs' in click ? click.clientArgs.action : {});
    expect(sim.clicksOf(runId)).toBe(1);
    expect(r2.status).toBe('observed');
    expect(r2.elements?.[0]?.text).toBe('21.–27. Dezember 2026');

    const toolResult = await browserActionClientTool.toToolResult({
      threadId: 'thread-7',
      stored: { clientArgs: 'clientArgs' in click ? click.clientArgs : {} } as never,
      result: r2,
      sse: undefined as never,
      userId: 'u1',
    });
    expect(toolResult.ok).not.toBe(false);
    expect(toolResult.toolResult.status).toBe('observed');
    expect(toolResult.toolResult.elements).toEqual(r2.elements);
  });
});

describe('K2 · Wirkung unbekannt: Seite ignoriert den Klick', () => {
  it('die Kontrolllesung zeigt die unveränderte Überschrift — kein Erfolg behauptbar', async () => {
    const sim = new ComputerUseSimulator({ ignoreClicks: true });
    const runId = sim.startRun(makeRequest('run-5'));

    const observe = await resolveStep(runId, { action: 'observe', targetId: CALENDAR_TARGET_ID });
    const r1 = sim.execute(
      runId,
      'step-1',
      'clientArgs' in observe ? observe.clientArgs.action : {}
    );
    const click = await resolveStep(runId, {
      action: 'click',
      targetId: CALENDAR_TARGET_ID,
      snapshotId: r1.snapshotId,
      ref: NEXT_WEEK_REF,
    });
    const r2 = sim.execute(runId, 'step-2', 'clientArgs' in click ? click.clientArgs.action : {});

    expect(sim.clicksOf(runId)).toBe(1);
    // Die Überschrift bleibt die alte — das Modell sieht im Ergebnis, dass der
    // Wochenwechsel NICHT bestätigt ist.
    expect(r2.elements?.[0]?.text).toBe('14.–20. Dezember 2026');
  });
});

describe('K3 · Wiederholung: identischer Interrupt doppelt zugestellt', () => {
  it('nur eine Ausführung, identisches Ergebnis bei erneutem Aufruf', async () => {
    const sim = new ComputerUseSimulator();
    const runId = sim.startRun(makeRequest('run-6'));

    const click = await resolveStep(runId, {
      action: 'click',
      targetId: CALENDAR_TARGET_ID,
      snapshotId: 's1',
      ref: NEXT_WEEK_REF,
    });
    const action = 'clientArgs' in click ? click.clientArgs.action : {};
    const first = sim.execute(runId, 'step-2', action);
    const second = sim.execute(runId, 'step-2', action);

    expect(second).toEqual(first);
    expect(sim.clicksOf(runId)).toBe(1);
  });

  it('resolve lehnt eine Aktion ab, die für das Ziel nicht freigegeben ist', async () => {
    const sim = new ComputerUseSimulator();
    const runId = sim.startRun(makeRequest('run-7'));
    const out = await resolveStep(runId, {
      action: 'fill',
      targetId: CALENDAR_TARGET_ID,
      snapshotId: 's1',
      ref: 'e1',
      text: 'x',
    });
    expect('error' in out).toBe(true);
  });

  it('resolve sperrt nach erschöpftem Budget', async () => {
    const sim = new ComputerUseSimulator();
    const runId = sim.startRun(makeRequest('run-8'));
    const priorSteps: PersistedStep[] = Array.from({ length: COMPUTER_USE_MAX_CALLS }, (_, i) => ({
      toolCallId: `step-${i}`,
      toolName: 'browser_action',
      args: { targetId: CALENDAR_TARGET_ID },
      result: { status: 'observed' },
    }));
    const out = await resolveStep(
      runId,
      { action: 'observe', targetId: CALENDAR_TARGET_ID },
      priorSteps
    );
    expect('error' in out).toBe(true);
    if ('error' in out) expect(out.error).toContain('Budget');
  });

  it('resolve lehnt ab, wenn der Adapter-Flag (Kill-Switch) aus ist', async () => {
    process.env.COMPUTER_USE_BROWSER = 'false';
    try {
      const sim = new ComputerUseSimulator();
      const runId = sim.startRun(makeRequest('run-flag'));
      const out = await resolveStep(runId, { action: 'observe', targetId: CALENDAR_TARGET_ID });
      expect('error' in out).toBe(true);
      if ('error' in out) expect(out.error).toContain('nicht freigeschaltet');
    } finally {
      delete process.env.COMPUTER_USE_BROWSER;
    }
  });

  it('resolve ohne freigegebenen Lauf (Web-Client) lehnt ab', async () => {
    const state = { clientCanComputerUse: false } as unknown as ChatGraphState;
    const out = await browserActionClientTool.resolve({
      threadId: 'thread-7',
      state,
      args: { action: 'observe', targetId: CALENDAR_TARGET_ID },
      priorSteps: [],
    });
    expect('error' in out).toBe(true);
  });
});
