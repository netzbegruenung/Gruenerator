/**
 * `browser_action` / `desktop_action`: Computer-Use — das Modell lässt die
 * Desktop-App (Tauri) ein freigegebenes lokales Ziel bedienen (Chrome-Tab oder
 * natives Fenster).
 *
 * Wie `check_sharepic` wird das Werkzeug nie serverseitig ausgeführt: `wrapTools`
 * hält den Aufruf im `clientToolGate`, der Zug pausiert mit einem `client_tool`-
 * Interrupt (inkl. `runId`/`clientToolTurnId`/`toolCallId`), die Tauri-App prüft
 * lokal gegen die Freigabe des Laufs, führt genau eine typisierte Aktion aus und
 * antwortet über `/resume`. Die Fortsetzung (`clientToolResume`) macht aus dem
 * `computerUseResult` das tool-result des zurückgehaltenen Aufrufs.
 *
 * Gate: nur wenn der Client `browser_action`/`desktop_action` in `clientTools`
 * meldet UND einen `computerUse`-Block (runId + Ziele) im Stream-Request sendet.
 * Web/Mobile/Voice sehen die Werkzeuge nie (siehe ADR
 * documentation/decisions/2026-12-15-computer-use-scope.md).
 */
import {
  BROWSER_ACTION_TOOL,
  COMPUTER_USE_MAX_CALLS,
  DESKTOP_ACTION_TOOL,
  computerUseActionSchema,
  parseComputerUseResult,
  type ComputerUseAction,
  type ComputerUseRequest,
  type ComputerUseTargetKind,
} from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';

import { createLogger } from '../../../utils/logger.js';
import {
  isComputerUseBrowserEnabled,
  isComputerUseDesktopEnabled,
} from '../services/agenticLoop/flags.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { LoopClientTool } from '../services/agenticLoop/clientToolRegistry.js';
import type { PersistedStep } from '../services/agenticLoop/types.js';

const log = createLogger('ComputerUse');

/** Nach zwei erfolglosen Versuchen am selben Ziel pausiert der Auftrag (Pilot). */
const MAX_FAILED_CALLS_PER_TARGET = 2;

/**
 * Single source of truth for "may the catalog mount a Computer-Use tool this
 * turn": the client announced the client tools AND a run with targets of the
 * given kind — AND the adapter's feature flag is on (Kill-Switch pro Adapter,
 * Pilot default AUS: COMPUTER_USE_BROWSER / COMPUTER_USE_DESKTOP).
 */
export function isComputerUseMountable(
  state: Pick<ChatGraphState, 'clientCanComputerUse' | 'computerUse' | 'enabledTools'>,
  kind: ComputerUseTargetKind
): boolean {
  if (!state.clientCanComputerUse || !state.computerUse) return false;
  if (!state.computerUse.targets.some((t) => t.kind === kind)) return false;
  const tool = kind === 'browser' ? BROWSER_ACTION_TOOL : DESKTOP_ACTION_TOOL;
  if (state.enabledTools?.[tool] === false) return false;
  return kind === 'browser' ? isComputerUseBrowserEnabled() : isComputerUseDesktopEnabled();
}

const ACTION_TOOL_DESCRIPTION = `Bedient ein freigegebenes lokales Ziel der Desktop-App (Chrome-Tab oder natives Fenster): liest die Oberfläche (observe), klickt (click), scrollt (scroll), navigiert (navigate, nur Browser) oder trägt Text ein (fill, nur freigegebene Entwurfsfelder).

Ziele und erlaubte Aktionen stehen im Auftrag — rufe NIEMALS eine Aktion auf ein Ziel auf, das nicht dafür freigegeben ist. Element-\`ref\`s stammen aus der letzten Momentaufnahme (\`snapshotId\`) und verfallen danach: bei \`stale_target\` nur neu mit observe lesen.

Pro Schritt genau EINE Aktion. Höchstens ${COMPUTER_USE_MAX_CALLS} Aufrufe pro Auftrag. Nach dem Ergebnis prüfe anhand der neuen Elemente, ob der Auftrag erfüllt ist — erst dann antworte.`;

export function makeBrowserActionTool(): Tool {
  return tool({
    description: ACTION_TOOL_DESCRIPTION,
    inputSchema: computerUseActionSchema,
    execute: async () => ({ error: 'browser_action wird nie direkt ausgeführt.' }),
  });
}

export function makeDesktopActionTool(): Tool {
  return tool({
    description: ACTION_TOOL_DESCRIPTION,
    inputSchema: computerUseActionSchema,
    execute: async () => ({ error: 'desktop_action wird nie direkt ausgeführt.' }),
  });
}

interface ResolvedComputerUse {
  clientArgs: Record<string, unknown>;
  runId: string;
}

/**
 * Gemeinsames `resolve` für beide Computer-Use-Werkzeuge: validiert die Aktion
 * gegen den im Request gemeldeten Auftrag (Ziel existiert, Aktion dafür
 * freigegeben, `navigate` nur Browser) und baut die clientArgs für die Tauri-App.
 * Budget: höchstens COMPUTER_USE_MAX_CALLS Loop-Aufrufe dieses Laufs, nach zwei
 * fehlgeschlagenen Versuchen am selben Ziel pausieren.
 */
function resolveComputerUse(
  loopToolName: string,
  expectedKind: ComputerUseTargetKind,
  state: ChatGraphState,
  args: Record<string, unknown>,
  priorSteps: PersistedStep[]
): { clientArgs: Record<string, unknown>; runId: string } | { error: string } {
  const computerUse: ComputerUseRequest | undefined = state.computerUse;
  if (!state.clientCanComputerUse || !computerUse) {
    return { error: 'Computer-Use ist für dieses Gerät nicht freigegeben.' };
  }
  // Defense in depth: auch wenn ein Ziel im Auftrag steht — ohne aktiven
  // Adapter-Flag (Kill-Switch) wird nichts ausgeführt.
  if (expectedKind === 'browser' && !isComputerUseBrowserEnabled()) {
    return { error: 'Der Browser-Adapter ist derzeit nicht freigeschaltet.' };
  }
  if (expectedKind === 'desktop' && !isComputerUseDesktopEnabled()) {
    return { error: 'Der Desktop-Adapter ist derzeit nicht freigeschaltet.' };
  }
  const parsed = computerUseActionSchema.safeParse(args);
  if (!parsed.success) {
    return {
      error:
        'Ungültige Aktion: genau eine typisierte Aktion (observe/navigate/scroll/click/fill) mit Ziel.',
    };
  }
  const action: ComputerUseAction = parsed.data;
  const target = computerUse.targets.find((t) => t.id === action.targetId);
  if (!target) {
    return { error: `Ziel „${action.targetId}“ ist in diesem Auftrag nicht freigegeben.` };
  }
  if (target.kind !== expectedKind) {
    return { error: `Ziel „${target.id}“ ist ein ${target.kind}-Ziel, nicht ${expectedKind}.` };
  }
  if (!target.actions.includes(action.action)) {
    return { error: `Aktion „${action.action}“ ist für Ziel „${target.id}“ nicht freigegeben.` };
  }
  if (action.action === 'navigate' && target.kind !== 'browser') {
    return { error: 'navigate ist nur für Browser-Ziele erlaubt.' };
  }

  const runSteps = priorSteps.filter(
    (s) => s.toolName === BROWSER_ACTION_TOOL || s.toolName === DESKTOP_ACTION_TOOL
  );
  if (runSteps.length >= COMPUTER_USE_MAX_CALLS) {
    return { error: 'Budget erschöpft — schließe den Auftrag mit dem erreichten Stand ab.' };
  }
  const failedAtTarget = runSteps.filter(
    (s) => s.ok === false && (s.args as { targetId?: unknown })?.targetId === action.targetId
  );
  if (failedAtTarget.length >= MAX_FAILED_CALLS_PER_TARGET) {
    return {
      error: `Zwei fehlgeschlagene Versuche an Ziel „${action.targetId}“ — pausiere und antworte mit dem Zwischenstand.`,
    };
  }

  return { clientArgs: { runId: computerUse.runId, action }, runId: computerUse.runId };
}

/** Gemeinsames `toToolResult`: mappt den `computerUseResult` der Tauri-App. */
async function computerUseToToolResult(result: unknown): Promise<{
  toolResult: Record<string, unknown>;
  ok?: false;
}> {
  const parsed = parseComputerUseResult(result);
  if (!parsed) {
    return { toolResult: { error: 'Die Desktop-App lieferte kein gültiges Ergebnis.' }, ok: false };
  }
  const base: Record<string, unknown> = {
    status: parsed.status,
    targetId: parsed.targetId,
    ...(parsed.snapshotId ? { snapshotId: parsed.snapshotId } : {}),
    ...(parsed.elements ? { elements: parsed.elements } : {}),
    ...(parsed.note ? { note: parsed.note } : {}),
  };
  // `denied` (lokal abgelehnt) und `cancelled` (Lauf beendet) sind harte Fehler
  // für die Karte; `stale_target`/`needs_user`/`outcome_unknown` sind Zustände,
  // mit denen das Modell weiterarbeiten kann (neu lesen / Person übernimmt).
  if (parsed.status === 'denied' || parsed.status === 'cancelled') {
    return { toolResult: base, ok: false };
  }
  return { toolResult: base };
}

export const browserActionClientTool: LoopClientTool = {
  loopToolName: BROWSER_ACTION_TOOL,
  clientToolName: BROWSER_ACTION_TOOL,
  async resolve({ state, args, priorSteps }) {
    const resolved = resolveComputerUse(BROWSER_ACTION_TOOL, 'browser', state, args, priorSteps);
    return 'error' in resolved
      ? resolved
      : { clientArgs: resolved.clientArgs, runId: resolved.runId };
  },
  async toToolResult({ threadId, result }) {
    const out = await computerUseToToolResult(result);
    if (out.ok === false) {
      log.info(
        `[ComputerUse] Schritt fehlgeschlagen (Thread ${threadId}): ${JSON.stringify(out.toolResult).slice(0, 200)}`
      );
    }
    return out;
  },
};

export const desktopActionClientTool: LoopClientTool = {
  loopToolName: DESKTOP_ACTION_TOOL,
  clientToolName: DESKTOP_ACTION_TOOL,
  async resolve({ state, args, priorSteps }) {
    const resolved = resolveComputerUse(DESKTOP_ACTION_TOOL, 'desktop', state, args, priorSteps);
    return 'error' in resolved
      ? resolved
      : { clientArgs: resolved.clientArgs, runId: resolved.runId };
  },
  async toToolResult({ threadId, result }) {
    const out = await computerUseToToolResult(result);
    if (out.ok === false) {
      log.info(
        `[ComputerUse] Schritt fehlgeschlagen (Thread ${threadId}): ${JSON.stringify(out.toolResult).slice(0, 200)}`
      );
    }
    return out;
  },
};
