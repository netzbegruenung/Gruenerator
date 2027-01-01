/**
 * Der Stand der Bestätigungskarten im Replay früherer Turns.
 *
 * Das gespeicherte Ergebnis eines Karten-Aufrufs sagt für immer „die Karte liegt
 * bereit, schreib das der Person“. Unverändert wieder eingespielt, folgte das
 * Modell dem auch, wenn derselbe Auftrag noch einmal kam: es kündigte eine Karte
 * an, ohne das Werkzeug zu rufen (#6969, 5/5 mit Gemma 4 `:balanced`).
 */
import { awaitsCardClick } from '../awaitingConfirmation.js';
import { currentCardStatus } from '../confirmActionService.js';

import type { PersistedStep } from './types.js';
import type { PersistedConfirmAction } from '@gruenerator/contracts';

type CardStatus = PersistedConfirmAction['status'];

/**
 * Gemessen, nicht nur formuliert: ohne „gehört nur zu jenem Auftrag“ verwies
 * Gemma 4 bei einer offenen Karte 6 von 6 Mal auf die alte, statt eine neue
 * anzulegen.
 */
const NEEDS_NEW_CALL =
  'Sie gehört nur zu jenem Auftrag: ein neuer oder wiederholter Auftrag braucht einen neuen Aufruf, sonst gibt es keine Karte dafür.';

const NOTE: Record<CardStatus, string> = {
  open: 'Die Bestätigungskarte steht unter der früheren Antwort und wartet noch auf den Klick; ausgeführt ist nichts.',
  confirmed:
    'Die Person hat die Bestätigungskarte schon bestätigt, die Aktion ist ausgeführt und gespeichert; es wartet keine Karte mehr.',
  rejected: 'Die Person hat die Bestätigungskarte abgelehnt, ausgeführt wurde nichts.',
  expired: 'Die Bestätigungskarte ist ohne Klick abgelaufen, ausgeführt wurde nichts.',
};

const COUNT_LABEL: Record<CardStatus, string> = {
  open: 'offen',
  confirmed: 'bestätigt und ausgeführt',
  rejected: 'abgelehnt',
  expired: 'abgelaufen',
};

/**
 * Welche Karte zu welchem Aufruf gehört, ist nicht gespeichert. Stehen die Karten
 * einer Antwort verschieden, nennt der Satz deshalb nur die Anzahlen.
 */
function cardNote(statuses: CardStatus[]): string {
  const kinds = [...new Set(statuses)];
  if (kinds.length === 0) return 'Für diesen Aufruf wurde früher eine Bestätigungskarte gezeigt.';
  if (kinds.length === 1) return NOTE[kinds[0]];
  const counts = kinds.map((k) => `${statuses.filter((s) => s === k).length} ${COUNT_LABEL[k]}`);
  return `Bestätigungskarten jener Antwort: ${counts.join(', ')}.`;
}

/** Ersetzt in Karten-Schritten das alte Ergebnis durch den heutigen Stand. */
export function withCurrentCardState(
  steps: readonly PersistedStep[],
  threadId: string
): Promise<PersistedStep[]> {
  return Promise.all(
    steps.map(async (step) => {
      if (!awaitsCardClick(step.result)) return step;
      const statuses = await Promise.all(
        (step.turnCards ?? []).map((card) => currentCardStatus(threadId, card))
      );
      return {
        ...step,
        result: { ok: true, note: `${cardNote(statuses)} ${NEEDS_NEW_CALL}` },
      };
    })
  );
}
