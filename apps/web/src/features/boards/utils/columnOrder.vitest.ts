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
    expect(ids(moveWithinColumn(groups, 'a', 'down', 'status'))).toEqual(['b', 'a', 'c', 'd']);
  });

  it('swaps a card with the one above it', () => {
    expect(ids(moveWithinColumn(groups, 'c', 'up', 'status'))).toEqual(['a', 'c', 'b', 'd']);
  });

  it('stamps every row with its column, like the drag reorder', () => {
    const rows = moveWithinColumn(groups, 'b', 'down', 'status');
    expect(rows?.map((r) => r.cells.status)).toEqual(['todo', 'todo', 'todo', 'done']);
  });

  it('does nothing at the edges or for an unknown card', () => {
    expect(moveWithinColumn(groups, 'a', 'up', 'status')).toBeNull();
    expect(moveWithinColumn(groups, 'd', 'down', 'status')).toBeNull();
    expect(moveWithinColumn(groups, 'x', 'down', 'status')).toBeNull();
  });
});
