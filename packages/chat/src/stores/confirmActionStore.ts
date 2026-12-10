import { create } from 'zustand';

import { confirmChatAction, type ConfirmActionOutcome } from '../lib/confirmAction';

import type { ConfirmActionData } from '../types/messageMetadata';

/**
 * Der Zustand jeder Bestätigungskarte, je `actionId`. Eine Antwort trägt so
 * viele Karten, wie das Modell Aktionen vorgeschlagen hat; bis 12/2026 hielt
 * die Nachricht nur EINE, jede weitere überschrieb die vorige, und von 13
 * vorgeschlagenen Board-Karten kam eine an.
 *
 * Hier statt im lokalen State der Karte, damit „Alle bestätigen" dieselben
 * Karten weiterschaltet, die einzeln geklickt werden können — Web und App.
 */
export type ConfirmCardStatus = 'idle' | 'loading' | 'confirmed' | 'rejected' | 'error' | 'expired';

export interface ConfirmCardState {
  status: ConfirmCardStatus;
  url?: string | null;
  error?: string;
}

/** Was eine Plattform nach einer Entscheidung zusätzlich tut (Cache, Markierung). */
export type ConfirmOutcomeHandler = (
  action: ConfirmActionData,
  outcome: ConfirmActionOutcome
) => void;

interface ConfirmActionStoreState {
  cards: Record<string, ConfirmCardState>;
  decide: (
    action: ConfirmActionData,
    confirmed: boolean,
    onOutcome?: ConfirmOutcomeHandler
  ) => Promise<void>;
  /** Bestätigt alle noch offenen Karten nacheinander, nie gleichzeitig. */
  confirmAll: (actions: ConfirmActionData[], onOutcome?: ConfirmOutcomeHandler) => Promise<void>;
  reset: (actionId: string) => void;
}

const IDLE: ConfirmCardState = { status: 'idle' };

export const useConfirmActionStore = create<ConfirmActionStoreState>((set, get) => ({
  cards: {},
  decide: async (action, confirmed, onOutcome) => {
    const current = get().cards[action.actionId]?.status ?? 'idle';
    if (current !== 'idle') return;
    set((s) => ({ cards: { ...s.cards, [action.actionId]: { status: 'loading' } } }));
    const outcome = await confirmChatAction(action, confirmed);
    const next: ConfirmCardState =
      outcome.status === 'error'
        ? { status: 'error', error: outcome.message }
        : outcome.status === 'confirmed'
          ? { status: 'confirmed', url: outcome.url }
          : { status: outcome.status };
    set((s) => ({ cards: { ...s.cards, [action.actionId]: next } }));
    onOutcome?.(action, outcome);
  },
  confirmAll: async (actions, onOutcome) => {
    // Nacheinander: mehrere Karten treffen oft dasselbe Board-Dokument, und
    // jede Bestätigung lädt und schreibt es einmal.
    for (const action of actions) {
      if ((get().cards[action.actionId]?.status ?? 'idle') !== 'idle') continue;
      await get().decide(action, true, onOutcome);
    }
  },
  reset: (actionId) => set((s) => ({ cards: { ...s.cards, [actionId]: IDLE } })),
}));

export function useConfirmCard(actionId: string): ConfirmCardState {
  return useConfirmActionStore((s) => s.cards[actionId] ?? IDLE);
}

/** Wie viele der Karten noch auf eine Entscheidung warten. */
export function countOpenConfirmCards(
  cards: Record<string, ConfirmCardState>,
  actions: ConfirmActionData[]
): number {
  return actions.filter((a) => (cards[a.actionId]?.status ?? 'idle') === 'idle').length;
}
