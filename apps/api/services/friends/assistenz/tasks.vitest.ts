import { describe, expect, it } from 'vitest';

import { cardToAskAbout, orderTasks } from './tasks.js';

import type { CardHistory } from './types.js';

const TODAY = '2027-01-07';
const card = (cardId: string, dueDate: string | null) => ({
  boardId: 'b1',
  boardTitle: 'Ratsarbeit',
  cardId,
  title: cardId,
  dueDate,
});
const history = (entries: Record<string, CardHistory>) => new Map(Object.entries(entries));

describe('orderTasks', () => {
  it('ordnet heute und morgen vor überfällig vor später vor ohne Datum', () => {
    const cards = ['2026-12-02', '2027-01-08', null, '2027-01-07', '2027-01-06', '2027-01-20'].map(
      (due, i) => card(`k${i}`, due)
    );
    expect(orderTasks(cards, TODAY).map((c) => c.dueDate)).toEqual([
      '2027-01-07',
      '2027-01-08',
      '2027-01-06',
      '2026-12-02',
      '2027-01-20',
      null,
    ]);
  });
});

describe('cardToAskAbout', () => {
  it('fragt beim zehnten Mal nach', () => {
    const cards = [card('a', null)];
    const shown = (n: number) => history({ 'b1:a': { shown: n, lastAsked: null } });
    expect(cardToAskAbout(cards, shown(9), TODAY)?.cardId).toBe('a');
    expect(cardToAskAbout(cards, shown(8), TODAY)).toBeNull();
  });

  it('fragt nach 14 Tagen Überfälligkeit nach', () => {
    expect(cardToAskAbout([card('a', '2026-12-24')], new Map(), TODAY)?.cardId).toBe('a');
    expect(cardToAskAbout([card('a', '2026-12-25')], new Map(), TODAY)).toBeNull();
  });

  it('fragt dieselbe Karte erst nach 30 Tagen wieder', () => {
    const cards = [card('a', '2026-11-01')];
    const asked = (day: string) => history({ 'b1:a': { shown: 20, lastAsked: day } });
    expect(cardToAskAbout(cards, asked('2026-12-09'), TODAY)).toBeNull();
    expect(cardToAskAbout(cards, asked('2026-12-08'), TODAY)?.cardId).toBe('a');
  });

  it('fragt höchstens nach einer Karte', () => {
    const cards = [card('neu', TODAY), card('alt', '2026-12-01'), card('älter', '2026-11-01')];
    expect(cardToAskAbout(cards, new Map(), TODAY)?.cardId).toBe('alt');
  });
});
