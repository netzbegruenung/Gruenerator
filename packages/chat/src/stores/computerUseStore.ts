/**
 * Zustand des aktiven Computer-Use-Laufs im Chat-Client.
 *
 * Phase 2: Der „Computer bedienen“-Toggle (Composer-Toolbar, nur Desktop-App)
 * startet über die injizierte Bridge einen Lauf in Tauri (`computer_use_start`)
 * und legt `runId` + Ziele hier ab. `buildRequestBody` hängt den Lauf als
 * `computerUse`-Block an jeden Stream-Request; `clientTools` führt Interrupts
 * über die Bridge aus. Stoppen beendet den Lauf lokal in der App.
 */
import { create } from 'zustand';

import { COMPUTER_USE_DEFAULT_TARGETS } from '../runtime/computerUseBridge';

import { useChatConfigStore } from './chatConfigStore';

import type { ComputerUseRequest, ComputerUseTarget } from '@gruenerator/contracts';

interface ComputerUseState {
  /** Ein Lauf ist freigegeben und läuft in der Desktop-App. */
  active: boolean;
  runId: string | null;
  targets: ComputerUseTarget[];
  error: string | null;
  starting: boolean;
  /** Startet den Lauf mit den Default-Zielen (Phase 2: Chrome-Profil). */
  start: (targets?: ComputerUseTarget[]) => Promise<void>;
  /** Stoppt den Lauf lokal und räumt auf. */
  stop: () => Promise<void>;
  /** computerUse-Block für den Stream-Request — undefined wenn inaktiv. */
  requestPayload: () => ComputerUseRequest | undefined;
}

export const useComputerUseStore = create<ComputerUseState>((set, get) => ({
  active: false,
  runId: null,
  targets: [],
  error: null,
  starting: false,

  start: async (targets = COMPUTER_USE_DEFAULT_TARGETS) => {
    const bridge = useChatConfigStore.getState().computerUse;
    if (!bridge) {
      set({ error: 'Computer-Use ist in dieser App nicht verfügbar.' });
      return;
    }
    if (get().active) return;
    set({ starting: true, error: null });
    try {
      const runId = await bridge.startRun(targets);
      set({ active: true, runId, targets, starting: false, error: null });
    } catch (err) {
      set({
        starting: false,
        active: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  stop: async () => {
    const { runId, active } = get();
    if (runId && active) {
      const bridge = useChatConfigStore.getState().computerUse;
      try {
        await bridge?.stop(runId);
      } catch {
        // Stop ist best-effort: der Lauf sperrt lokal sowieso ab.
      }
    }
    set({ active: false, runId: null, targets: [], error: null });
  },

  requestPayload: () => {
    const { active, runId, targets } = get();
    if (!active || !runId || targets.length === 0) return undefined;
    return { version: 1, runId, targets };
  },
}));
