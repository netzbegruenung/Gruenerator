/**
 * Bridge-Typ für Computer-Use: die Host-App (Tauri-Desktop) injiziert sie in die
 * ChatConfig (`useChatConfigStore`), genau wie `runPython`. Der Chat-Client
 * (packages/chat) kennt damit nur diesen Typ — kein Tauri-Import nötig.
 *
 * Phase 2: `startRun` legt in der Desktop-App einen Lauf mit freigegebenen
 * Zielen an und liefert die `runId`; `execute` führt genau einen Schritt lokal
 * aus (Idempotenz über `toolCallId` in der App); `stop` beendet den Lauf.
 */
import type {
  ComputerUseRequest,
  ComputerUseResult,
  ComputerUseTarget,
} from '@gruenerator/contracts';

export interface ComputerUseBridge {
  /** Legt einen Lauf an und gibt die runId zurück. */
  startRun: (targets: ComputerUseTarget[]) => Promise<string>;
  /** Führt einen Schritt aus; Ergebnis als computerUseResult. */
  execute: (runId: string, toolCallId: string, action: unknown) => Promise<ComputerUseResult>;
  /** Bestätigt oder lehnt einen wartenden fill-Aufruf ab (Phase 3). */
  confirm?: (runId: string, toolCallId: string, approved: boolean) => Promise<unknown>;
  /** Stoppt den Lauf lokal (sperrt, verwirft Referenzen). */
  stop: (runId: string) => Promise<void>;
}

/** Default-Ziele Phase 2/3: Chrome-Ziel im aktuellen Profil (eigener Tab).
 *  Das Desktop-Ziel wird mit konkreter window_id erst nach Fensterauswahl
 *  ergänzt — Phase 3 UI. */
export const COMPUTER_USE_DEFAULT_TARGETS: ComputerUseTarget[] = [
  {
    id: 'chrome',
    kind: 'browser',
    actions: ['observe', 'navigate', 'scroll', 'click'],
    label: 'Chrome (aktuelles Profil)',
  },
];

/** Baut den computerUse-Block für den Stream-Request — oder undefined. */
export function computerUseRequestPayload(
  runId: string,
  targets: ComputerUseTarget[]
): ComputerUseRequest {
  return { version: 1, runId, targets };
}
