import { type SheetOperation } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

import { applyHighlight, touchedRanges, undoChatEdit } from './chatEditHighlight';

describe('touchedRanges', () => {
  it('returns the target range of setValues', () => {
    const ops: SheetOperation[] = [
      { type: 'set_range_values', range: 'A1:B2', values: [['x']], sheet: 'Daten' },
    ];
    expect(touchedRanges(ops)).toEqual([{ sheetId: 'Daten', range: 'A1:B2' }]);
  });

  it('turns insert_rows and insert_columns into row/column ranges on the active sheet', () => {
    const ops: SheetOperation[] = [
      { type: 'insert_rows', at: 3, count: 2 },
      { type: 'insert_columns', at: 'B', count: 3 },
    ];
    expect(touchedRanges(ops)).toEqual([
      { sheetId: '', range: '3:4' },
      { sheetId: '', range: 'B:D' },
    ]);
  });

  it('uses the cell of formulas and ignores ops without a target', () => {
    const ops: SheetOperation[] = [
      { type: 'set_formula', cell: 'D2', formula: '=1' },
      { type: 'add_sheet', name: 'Neu' },
      { type: 'delete_rows', at: 2, count: 1 },
    ];
    expect(touchedRanges(ops)).toEqual([{ sheetId: '', range: 'D2' }]);
  });
});

describe('applyHighlight', () => {
  it('highlights per sheet and disposes every highlight on cleanup', () => {
    const dispose = vi.fn();
    const highlightRanges = vi.fn(() => ({ dispose }));
    const sheet = { getRange: vi.fn((a1: string) => ({ a1 })), highlightRanges };
    const workbook = { getSheetByName: vi.fn(() => sheet), getActiveSheet: () => sheet };
    const api = { getActiveWorkbook: () => workbook };
    const cleanup = applyHighlight(api as never, [
      { sheetId: '', range: 'A1' },
      { sheetId: 'Daten', range: 'B2' },
    ]);
    expect(highlightRanges).toHaveBeenCalledTimes(2);
    cleanup();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it('skips ranges Univer rejects', () => {
    const highlightRanges = vi.fn();
    const sheet = {
      getRange: vi.fn(() => {
        throw new Error('bad');
      }),
      highlightRanges,
    };
    const api = { getActiveWorkbook: () => ({ getActiveSheet: () => sheet }) };
    expect(() => applyHighlight(api as never, [{ sheetId: '', range: '??' }])()).not.toThrow();
    expect(highlightRanges).not.toHaveBeenCalled();
  });
});

describe('undoChatEdit', () => {
  it('undoes every step, then cleans up', async () => {
    const undo = vi.fn(async () => true);
    const cleanup = vi.fn();
    await undoChatEdit({ undo, steps: 3, cleanup });
    expect(undo).toHaveBeenCalledTimes(3);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
