import { describe, expect, it } from 'vitest';

import { moveWithinColumn } from './columnOrder';

import type { Row, RowGroup } from '../types';

const row = (id: string, status: string): Row => ({ id, cells: { status } }) as unknown as Row;
const group = (groupId: string, rows: Row[]): RowGroup =>
  ({ groupId, groupName: groupId, groupColor: 'transparent', rows }) as RowGroup;

const groups = [
  group('todo', [row('a', 'todo'), row('b', 'todo'), row('c', 'todo')]),
  group('done', [row('d', 'done')]),
];
const ids = (rows: Row[] | null) => rows?.map((r) => r.id) ?? null;

describe('moveWithinColumn', () => {
  it('swaps a card with the one below it and keeps the other columns', () => {
    expect(ids(moveWithinColumn(groups, 'a', 'down'))).toEqual(['b', 'a', 'c', 'd']);
  });

  it('swaps a card with the one above it', () => {
    expect(ids(moveWithinColumn(groups, 'c', 'up'))).toEqual(['a', 'c', 'b', 'd']);
  });

  // Gruppiert eine Checkbox, heißen die Spalten `_checked`/`_unchecked`; der
  // Zellwert bleibt `true`/`false`. Ein Umsortieren darf ihn nicht überschreiben.
  it('leaves every cell untouched, also for checkbox and ungrouped columns', () => {
    const done = { id: 'e', cells: { erledigt: true } } as unknown as Row;
    const open = { id: 'f', cells: { erledigt: false } } as unknown as Row;
    const loose = { id: 'g', cells: { erledigt: null } } as unknown as Row;
    const rows = moveWithinColumn(
      [group('_unchecked', [open, loose]), group('_checked', [done])],
      'f',
      'down'
    );
    expect(rows?.map((r) => r.id)).toEqual(['g', 'f', 'e']);
    // The whole cell object, not just the one field: a reorder must not write
    // any key at all (the old code stamped the group id onto the field).
    expect(rows?.map((r) => r.cells)).toEqual([
      { erledigt: null },
      { erledigt: false },
      { erledigt: true },
    ]);
  });

  it('does nothing at the edges or for an unknown card', () => {
    expect(moveWithinColumn(groups, 'a', 'up')).toBeNull();
    expect(moveWithinColumn(groups, 'd', 'down')).toBeNull();
    expect(moveWithinColumn(groups, 'x', 'down')).toBeNull();
  });
});
