import { create } from 'zustand';

import { confirmChatAction, type ConfirmActionOutcome } from '../lib/confirmAction';

import type { ConfirmActionData } from '../types/messageMetadata';
import type { SiteFormChoice } from '@gruenerator/contracts';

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
    onOutcome?: ConfirmOutcomeHandler,
    /** What a design card was confirmed with (`create_site_form` only). */
    choice?: SiteFormChoice
  ) => Promise<void>;
  /** Bestätigt alle noch offenen Karten nacheinander, nie gleichzeitig. */
  confirmAll: (actions: ConfirmActionData[], onOutcome?: ConfirmOutcomeHandler) => Promise<void>;
  reset: (actionId: string) => void;
}

const IDLE: ConfirmCardState = { status: 'idle' };

/**
 * Der effektive Karten-Zustand: der Session-Store hat Vorrang, solange er einen
 * Eintrag kennt (Live-Entscheidung dieser Session). Danach greift der
 * serverseitig persistierte Stand der Karte (#6838) — so überlebt die
 * entschiedene Pille mit Ergebnis-Link und die „Aktion abgelaufen"-Marke einen
 * Reload, statt dass die Karte verschwindet.
 */
export function effectiveConfirmCardState(
  action: ConfirmActionData,
  cards: Record<string, ConfirmCardState>
): ConfirmCardState {
  const stored = cards[action.actionId];
  if (stored) return stored;
  switch (action.status) {
    case 'confirmed':
      return { status: 'confirmed', url: action.resultUrl ?? null };
    case 'rejected':
      return { status: 'rejected' };
    case 'expired':
      return { status: 'expired' };
    default:
      return IDLE;
  }
}

export const useConfirmActionStore = create<ConfirmActionStoreState>((set, get) => ({
  cards: {},
  decide: async (action, confirmed, onOutcome, choice) => {
    const current = effectiveConfirmCardState(action, get().cards).status;
    if (current !== 'idle') return;
    set((s) => ({ cards: { ...s.cards, [action.actionId]: { status: 'loading' } } }));
    const outcome = choice
      ? await confirmChatAction(action, confirmed, choice)
      : await confirmChatAction(action, confirmed);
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
      if (!isBulkConfirmable(action, get().cards)) continue;
      await get().decide(action, true, onOutcome);
    }
  },
  reset: (actionId) => set((s) => ({ cards: { ...s.cards, [actionId]: IDLE } })),
}));

const NO_STORE_ENTRIES: Record<string, ConfirmCardState> = {};

export function useConfirmCard(action: ConfirmActionData): ConfirmCardState {
  // Feingranularer Selektor wie bisher: nur der eigene Eintrag löst ein
  // Re-Render aus, nicht jede Änderung irgend einer Karte. Der persistierte
  // Stand (#6838) ist eine reine Funktion der Aktion und braucht keinen Store.
  const stored = useConfirmActionStore((s) => s.cards[action.actionId]);
  return stored ?? effectiveConfirmCardState(action, NO_STORE_ENTRIES);
}

/** A design card takes a choice, so no collective click can decide it. */
function isBulkConfirmable(
  action: ConfirmActionData,
  cards: Record<string, ConfirmCardState>
): boolean {
  return (
    action.type !== 'create_site_form' && effectiveConfirmCardState(action, cards).status === 'idle'
  );
}

/** Wie viele der Karten „Alle bestätigen" entscheiden kann. */
export function countOpenConfirmCards(
  cards: Record<string, ConfirmCardState>,
  actions: ConfirmActionData[]
): number {
  return actions.filter((a) => isBulkConfirmable(a, cards)).length;
}
