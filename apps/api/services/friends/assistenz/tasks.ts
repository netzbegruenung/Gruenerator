/** Welche Karten ins Briefing kommen und nach welcher Groala nachfragt. */
import { sortByDue, type MyOpenCard } from '../../boards/myOpenCards.js';
import { daysBetween, shiftDay } from '../../briefing/time.js';

import type { CardHistory } from './types.js';

/** Beim so vielten Mal im Briefing fragt Groala nach. */
const ASK_AT_SHOWING = 10;
const ASK_OVERDUE_DAYS = 14;
const ASK_AGAIN_DAYS = 30;

export const cardKey = (card: Pick<MyOpenCard, 'boardId' | 'cardId'>): string =>
  `${card.boardId}:${card.cardId}`;

/**
 * Heute und morgen, dann Überfälliges (jüngstes zuerst), dann Späteres, dann
 * ohne Datum: sonst belegen drei alte Karten jeden Morgen alle Plätze.
 */
export function orderTasks(cards: readonly MyOpenCard[], today: string): MyOpenCard[] {
  const tomorrow = shiftDay(today, 1);
  const sorted = sortByDue(cards);
  const soon = sorted.filter((c) => c.dueDate === today || c.dueDate === tomorrow);
  const overdue = sorted.filter((c) => c.dueDate !== null && c.dueDate < today).reverse();
  const rest = sorted.filter((c) => c.dueDate === null || c.dueDate > tomorrow);
  return [...soon, ...overdue, ...rest];
}

/** Die erste gezeigte Karte, die schon lange liegt und nach der länger nicht gefragt wurde. */
export function cardToAskAbout(
  shown: readonly MyOpenCard[],
  history: ReadonlyMap<string, CardHistory>,
  today: string
): MyOpenCard | null {
  return (
    shown.find((card) => {
      const past = history.get(cardKey(card));
      const lingering =
        (past?.shown ?? 0) >= ASK_AT_SHOWING - 1 ||
        (card.dueDate !== null && daysBetween(card.dueDate, today) >= ASK_OVERDUE_DAYS);
      const askedRecently =
        !!past?.lastAsked && daysBetween(past.lastAsked, today) < ASK_AGAIN_DAYS;
      return lingering && !askedRecently;
    }) ?? null
  );
}
