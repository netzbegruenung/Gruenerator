import { describe, expect, it } from 'vitest';

import { orderTasks } from './tasks.js';

const TODAY = '2027-01-07';
const card = (cardId: string, dueDate: string | null) => ({
  boardId: 'b1',
  boardTitle: 'Ratsarbeit',
  cardId,
  title: cardId,
  dueDate,
});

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
