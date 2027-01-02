/** In welcher Reihenfolge die Karten ins Briefing kommen. */
import { sortByDue, type MyOpenCard } from '../../boards/myOpenCards.js';
import { shiftDay } from '../../briefing/time.js';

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
