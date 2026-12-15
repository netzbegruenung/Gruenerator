/**
 * Simulierter Desktop-Executor für Computer-Use-Tests (Plan Phase 0, Änderung 1):
 * bildet den kontrollierten Testkalender ab und implementiert dasselbe Protokoll,
 * das später die Tauri-App lokal erfüllt — Freigaben pro Lauf (`runId`),
 * Idempotenz über `toolCallId`, Budget, typisierte Aktionen.
 *
 * Testkalender: Woche 0 zeigt „14.–20. Dezember 2026“ mit der Schaltfläche
 * „Nächste Woche“ (ref `e3`), Woche 1 „21.–27. Dezember 2026“. Mit
 * `ignoreClicks` registriert die Seite den Klick, ignoriert ihn aber (K2).
 */
import {
  COMPUTER_USE_MAX_CALLS,
  computerUseActionSchema,
  type ComputerUseAction,
  type ComputerUseElement,
  type ComputerUseRequest,
  type ComputerUseResult,
  type ComputerUseTarget,
} from '@gruenerator/contracts';

const WEEK_HEADINGS = ['14.–20. Dezember 2026', '21.–27. Dezember 2026'];
export const CALENDAR_TARGET_ID = 'calendar';
export const NEXT_WEEK_REF = 'e3';

interface SimRun {
  runId: string;
  targets: ComputerUseTarget[];
  active: boolean;
  weekOffset: number;
  clicks: number;
  snapshotSeq: number;
  /** Idempotenz: toolCallId → Ergebnis. Eine doppelte Zustellung liefert das
   *  gespeicherte Ergebnis, ohne erneut auszuführen. */
  callResults: Map<string, ComputerUseResult>;
}

export class ComputerUseSimulator {
  private runs = new Map<string, SimRun>();
  private runSeq = 0;

  constructor(private readonly opts: { ignoreClicks?: boolean } = {}) {}

  /** Legt einen Lauf an — in Produktion erzeugt Tauri die runId und die Freigaben. */
  startRun(request: ComputerUseRequest): string {
    const runId = `sim-run-${++this.runSeq}`;
    this.runs.set(runId, {
      runId,
      targets: request.targets,
      active: true,
      weekOffset: 0,
      clicks: 0,
      snapshotSeq: 0,
      callResults: new Map(),
    });
    return runId;
  }

  stopRun(runId: string): void {
    const run = this.runs.get(runId);
    if (run) run.active = false;
  }

  clicksOf(runId: string): number {
    return this.runs.get(runId)?.clicks ?? -1;
  }

  private snapshotElements(run: SimRun): ComputerUseElement[] {
    const heading = WEEK_HEADINGS[Math.min(run.weekOffset, WEEK_HEADINGS.length - 1)];
    return [
      { ref: 'e1', role: 'heading', text: heading },
      { ref: NEXT_WEEK_REF, role: 'button', text: 'Nächste Woche' },
    ];
  }

  private denied(targetId: string, note: string): ComputerUseResult {
    return { status: 'denied', targetId, note };
  }

  /**
   * Führt genau einen Schritt aus — das Protokoll der Tauri-App: unbekannter
   * Lauf → `cancelled`, doppelte toolCallId → gespeichertes Ergebnis, Budget
   * erschöpft → `cancelled`, Aktion nicht freigegeben → `denied`.
   */
  execute(runId: string, toolCallId: string, rawAction: unknown): ComputerUseResult {
    const run = this.runs.get(runId);
    if (!run || !run.active) {
      return { status: 'cancelled', targetId: 'unknown', note: 'Lauf unbekannt oder beendet.' };
    }
    const known = run.callResults.get(toolCallId);
    if (known) return known;

    const parsed = computerUseActionSchema.safeParse(rawAction);
    if (!parsed.success) {
      const result: ComputerUseResult = {
        status: 'denied',
        targetId: 'unknown',
        note: 'Ungültige Aktion.',
      };
      run.callResults.set(toolCallId, result);
      return result;
    }
    const action: ComputerUseAction = parsed.data;

    if (run.callResults.size >= COMPUTER_USE_MAX_CALLS) {
      const result: ComputerUseResult = {
        status: 'cancelled',
        targetId: action.targetId,
        note: 'Budget erschöpft.',
      };
      run.callResults.set(toolCallId, result);
      return result;
    }

    const target = run.targets.find((t) => t.id === action.targetId);
    if (!target || !target.actions.includes(action.action)) {
      return this.denied(action.targetId, 'Ziel oder Aktion nicht freigegeben.');
    }

    let result: ComputerUseResult;
    if (action.action === 'observe') {
      const snapshotId = `s${++run.snapshotSeq}`;
      result = {
        status: 'observed',
        targetId: action.targetId,
        snapshotId,
        elements: this.snapshotElements(run),
      };
    } else if (action.action === 'click') {
      if (action.ref !== NEXT_WEEK_REF) {
        result = {
          status: 'stale_target',
          targetId: action.targetId,
          note: `Unbekannte Referenz „${action.ref}“.`,
        };
      } else {
        run.clicks += 1;
        if (!this.opts.ignoreClicks && run.weekOffset < WEEK_HEADINGS.length - 1) {
          run.weekOffset += 1;
        }
        const snapshotId = `s${++run.snapshotSeq}`;
        result = {
          status: 'observed',
          targetId: action.targetId,
          snapshotId,
          elements: this.snapshotElements(run),
        };
      }
    } else {
      // scroll/navigate/fill: im Pilot-Simulator nur lesend abgebildet.
      const snapshotId = `s${++run.snapshotSeq}`;
      result = {
        status: 'observed',
        targetId: action.targetId,
        snapshotId,
        elements: this.snapshotElements(run),
      };
    }

    run.callResults.set(toolCallId, result);
    return result;
  }
}
