/**
 * DEV-ONLY Browser-Simulator für Computer-Use (Phase 0, E2E-Test im Browser).
 *
 * Aktiv NUR auf localhost mit `?computerUseSim=1` in der URL: simuliert den
 * Testkalender, den in Produktion die Tauri-App über MCP bedient. Erlaubt, den
 * kompletten clientseitigen Flow (clientTools-Meldung → `computerUse`-Block im
 * Request → `client_tool`-Interrupt → lokaler Executor → Resume mit
 * runId/clientToolTurnId) gegen einen Mock-Server im Browser zu testen.
 *
 * Niemals in Produktion aktiv: `import.meta.env.DEV` + localhost + explizites
 * Query-Flag.
 */
import type { ComputerUseRequest, ComputerUseResult } from '@gruenerator/contracts';

export function computerUseSimActive(): boolean {
  // `import.meta.env` ohne vite/client-Typen (Build-tsconfig): über unknown casten.
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  if (env.MODE === 'production') return false;
  if (typeof window === 'undefined') return false;
  if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return false;
  }
  return new URLSearchParams(window.location.search).get('computerUseSim') === '1';
}

const WEEK_HEADINGS = ['14.–20. Dezember 2026', '21.–27. Dezember 2026'];
export const SIM_CALENDAR_TARGET = 'calendar';
export const SIM_NEXT_WEEK_REF = 'e3';

interface SimState {
  weekOffset: number;
  clicks: number;
  snapshotSeq: number;
  callResults: Map<string, ComputerUseResult>;
}

const simState: SimState = {
  weekOffset: 0,
  clicks: 0,
  snapshotSeq: 0,
  callResults: new Map(),
};

/** runId der Sim-Session — pro Browser-Session stabil, wie von Tauri erzeugt. */
export function computerUseSimRequest(): ComputerUseRequest | undefined {
  if (!computerUseSimActive()) return undefined;
  let runId = window.sessionStorage.getItem('gruenerator-sim-runId');
  if (!runId) {
    runId = `sim-run-${crypto.randomUUID()}`;
    window.sessionStorage.setItem('gruenerator-sim-runId', runId);
  }
  return {
    version: 1,
    runId,
    targets: [
      {
        id: SIM_CALENDAR_TARGET,
        kind: 'browser',
        actions: ['observe', 'click'],
        label: 'Kalender-Tab (Sim)',
      },
    ],
  };
}

/**
 * Lokaler Executor für `browser_action`/`desktop_action`-Interrupts im
 * Sim-Modus. `args` ist das serverseitige `clientArgs` = `{ runId, action }`.
 * Idempotent über `toolCallId` (steckt im Interrupt, wird hier als
 * `args.toolCallId` erwartet — der Mock-Server setzt es mit).
 */
export function computerUseSimExecute(args: Record<string, unknown>): ComputerUseResult {
  const action = (args.action ?? {}) as Record<string, unknown>;
  const toolCallId =
    typeof args.toolCallId === 'string'
      ? args.toolCallId
      : `sim-${simState.snapshotSeq}-${String(action.action)}`;
  const known = simState.callResults.get(toolCallId);
  if (known) return known;

  const targetId = typeof action.targetId === 'string' ? action.targetId : '';
  const kind = typeof action.action === 'string' ? action.action : '';
  const denied = (note: string): ComputerUseResult => {
    const r: ComputerUseResult = { status: 'denied', targetId, note };
    simState.callResults.set(toolCallId, r);
    return r;
  };
  if (targetId !== SIM_CALENDAR_TARGET) return denied('Ziel nicht freigegeben.');
  if (kind !== 'observe' && kind !== 'click')
    return denied(`Aktion „${kind}“ im Pilot nicht freigegeben.`);

  let result: ComputerUseResult;
  if (kind === 'observe') {
    const snapshotId = `s${++simState.snapshotSeq}`;
    result = {
      status: 'observed',
      targetId,
      snapshotId,
      elements: [
        { ref: 'e1', role: 'heading', text: WEEK_HEADINGS[simState.weekOffset] },
        { ref: SIM_NEXT_WEEK_REF, role: 'button', text: 'Nächste Woche' },
      ],
    };
  } else {
    const ref = typeof action.ref === 'string' ? action.ref : '';
    if (ref !== SIM_NEXT_WEEK_REF) {
      result = { status: 'stale_target', targetId, note: `Unbekannte Referenz „${ref}“.` };
    } else {
      simState.clicks += 1;
      if (simState.weekOffset < WEEK_HEADINGS.length - 1) simState.weekOffset += 1;
      const snapshotId = `s${++simState.snapshotSeq}`;
      result = {
        status: 'observed',
        targetId,
        snapshotId,
        elements: [
          { ref: 'e1', role: 'heading', text: WEEK_HEADINGS[simState.weekOffset] },
          { ref: SIM_NEXT_WEEK_REF, role: 'button', text: 'Nächste Woche' },
        ],
      };
    }
  }
  simState.callResults.set(toolCallId, result);
  return result;
}

/** Klickzähler für assertions im Dev-Tooling. */
export function computerUseSimClicks(): number {
  return simState.clicks;
}
