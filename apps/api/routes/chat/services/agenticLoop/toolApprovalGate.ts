import { createLogger } from '../../../../utils/logger.js';

import { evaluateApproval } from './approvalPolicy.js';
import { type PendingToolCall, type ToolOrigin } from './types.js';

const log = createLogger('toolApprovalGate');

export interface ToolApprovalGate {
  /**
   * `true` ⇒ der Aufruf wurde zurückgehalten; der Zug bricht ab und fragt.
   * Der Aufrufer darf das Werkzeug dann NICHT ausführen.
   */
  hold(call: { toolName: string; stepId: string; args: Record<string, unknown> }): boolean;
  /** Ob `hold` diesen Aufruf zurückhielte, ohne eine Freigabe zu verbrauchen. */
  wouldHold(toolName: string): boolean;
  /**
   * Hält das Abbruch-Signal zurück, bis die zurückgegebene Funktion lief: wer
   * vor `hold` noch nachsieht, fiele sonst aus der Rückfrage heraus, wenn ein
   * Geschwister-Aufruf schon abbricht.
   */
  defer(): () => void;
  /**
   * Die Absage für ein Werkzeug, das die Person in DIESER Fortsetzung gerade
   * abgelehnt hat, sonst null. Der Aufrufer führt dann weder aus noch fragt er.
   */
  refusal(toolName: string): string | null;
  pending(): PendingToolCall[];
  hasPending(): boolean;
  /** Bricht den Loop ab, sobald der erste Aufruf zurückgehalten wurde. */
  signal: AbortSignal;
}

/**
 * Das Gate hält den Aufruf nur an und merkt ihn vor — abgebrochen wird über das
 * Signal, nicht über eine Ausnahme: `gather()` fängt jeden Fehler und würde
 * danach trotzdem synthetisieren (siehe `loopEngine`).
 *
 * `grantedOnce` trägt die Einmal-Freigaben der Fortsetzung, gezählt statt
 * gesetzt: dieselbe Person kann dasselbe Werkzeug in einem Zug zweimal
 * freigeben, und die zweite Freigabe darf die erste nicht mitverbrauchen.
 */
export function createToolApprovalGate(params: {
  enabled: boolean;
  allowlist: ReadonlySet<string>;
  originFor: (toolName: string) => ToolOrigin | null;
  titleFor?: (toolName: string) => string | undefined;
  serverNameFor?: (toolName: string) => string | undefined;
  grantedOnce?: ReadonlyMap<string, number>;
  /**
   * Die `scopeKey`s, die die Person in der Entscheidung zu dieser Fortsetzung
   * ohne Begründung abgelehnt hat. Ohne die Sperre rief das Modell live (19.11.2026, nuudel)
   * nach „Ablehnen" sofort dasselbe Werkzeug mit neu geratenen Argumenten auf,
   * und die Person bekam die nächste Karte statt einer Frage.
   */
  deniedOnce?: ReadonlySet<string>;
}): ToolApprovalGate {
  const controller = new AbortController();
  const held = new Map<string, PendingToolCall>();
  const remainingGrants = new Map<string, number>(params.grantedOnce ?? []);
  let deferred = 0;
  const abortWhenReady = () => {
    if (deferred === 0 && held.size > 0) controller.abort();
  };

  return {
    signal: controller.signal,
    pending: () => [...held.values()],
    hasPending: () => held.size > 0,
    wouldHold(toolName) {
      if (!params.enabled) return false;
      const origin = params.originFor(toolName);
      const verdict = evaluateApproval({ toolName, origin, allowlist: params.allowlist });
      return verdict.required && !remainingGrants.get(verdict.scopeKey);
    },
    defer() {
      deferred += 1;
      return () => {
        deferred -= 1;
        abortWhenReady();
      };
    },
    refusal(toolName) {
      if (!params.enabled || !params.deniedOnce?.size) return null;
      const origin = params.originFor(toolName);
      const verdict = evaluateApproval({ toolName, origin, allowlist: params.allowlist });
      if (!verdict.required || !params.deniedOnce.has(verdict.scopeKey)) return null;
      log.info(`[Freigabe] ${toolName} nach Ablehnung erneut versucht — abgewiesen`);
      return 'Die Person hat diesen Aufruf gerade abgelehnt. Ruf das Werkzeug in dieser Antwort nicht erneut auf. Sag knapp, dass nichts passiert ist, und frag, was anders sein soll.';
    },
    hold({ toolName, stepId, args }) {
      if (!params.enabled) return false;
      const origin = params.originFor(toolName);
      const verdict = evaluateApproval({ toolName, origin, allowlist: params.allowlist });
      if (!verdict.required) return false;

      const grants = remainingGrants.get(verdict.scopeKey) ?? 0;
      if (grants > 0) {
        remainingGrants.set(verdict.scopeKey, grants - 1);
        return false;
      }

      // Geschwister-Aufrufe desselben Model-Steps laufen nebenläufig: der erste
      // bricht ab, die übrigen sammeln sich noch ein und werden mitgefragt.
      held.set(stepId, {
        toolCallId: stepId,
        toolName,
        args,
        scopeKey: verdict.scopeKey,
        ...(params.titleFor?.(toolName) ? { title: params.titleFor(toolName) as string } : {}),
        ...(params.serverNameFor?.(toolName)
          ? { serverName: params.serverNameFor(toolName) as string }
          : {}),
      });
      log.info(`[Freigabe] ${toolName} zurückgehalten (${verdict.scopeKey})`);
      abortWhenReady();
      return true;
    },
  };
}
