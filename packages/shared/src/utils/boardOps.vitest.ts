import { describe, expect, it } from 'vitest';

import { applyBoardOps, type BoardDocJson } from './boardOps.js';

const ctx = { userId: 'u1', now: '2026-12-16T10:00:00.000Z' };

function board(): BoardDocJson {
  return {
    fields: [
      { id: 'field-title', name: 'Titel', type: 'text', typeOptions: {}, order: 0 },
      {
        id: 'field-status',
        name: 'Status',
        type: 'singleSelect',
        typeOptions: {
          options: [
            { id: 's-todo', name: 'Offen', color: '#7c9885' },
            { id: 's-done', name: 'Erledigt', color: '#c9a0a0', isDone: true },
          ],
        },
        order: 1,
      },
    ],
    rows: [
      {
        id: 'r1',
        cells: { 'field-title': 'Plakate', 'field-status': 's-todo' },
        createdBy: 'u1',
        createdAt: 'x',
      },
    ],
    views: [],
  };
}

const columnNames = (s: BoardDocJson) =>
  (
    s.fields.find((f) => f.id === 'field-status')?.typeOptions as {
      options: Array<{ name: string }>;
    }
  ).options.map((o) => o.name);

describe('applyBoardOps', () => {
  it('add_column appends like addBoardStatusColumns', () => {
    const result = applyBoardOps(board(), [{ op: 'add_column', name: 'In Prüfung' }], ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(columnNames(result.state)).toEqual(['Offen', 'Erledigt', 'In Prüfung']);
    expect(result.changed.fields).toEqual([1]);
    expect(result.results[0]?.note).toBe('Spalte „In Prüfung" angelegt.');
  });

  it('add_column of an existing name changes nothing and says so', () => {
    const result = applyBoardOps(board(), [{ op: 'add_column', name: 'offen' }], ctx);
    expect(result.ok && result.changed.fields).toEqual([]);
    expect(result.ok && result.results[0]?.note).toBe('Spalte „offen" gibt es schon.');
  });

  it('ops apply in order on one copy', () => {
    const result = applyBoardOps(
      board(),
      [
        { op: 'add_column', name: 'In Prüfung' },
        { op: 'add_column', name: 'in prüfung' },
      ],
      ctx
    );
    expect(result.ok && columnNames(result.state)).toEqual(['Offen', 'Erledigt', 'In Prüfung']);
  });

  it('leaves the input untouched', () => {
    const input = board();
    const before = structuredClone(input);
    applyBoardOps(input, [{ op: 'add_column', name: 'Neu' }], ctx);
    expect(input).toEqual(before);
  });

  it('refuses on a board without status field', () => {
    const result = applyBoardOps(
      { fields: [], rows: [], views: [] },
      [{ op: 'add_column', name: 'A' }],
      ctx
    );
    expect(result).toMatchObject({ ok: false, code: 'invalid', opIndex: 0 });
  });
});
