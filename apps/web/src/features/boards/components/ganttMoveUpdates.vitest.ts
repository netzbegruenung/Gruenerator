import { describe, expect, it } from 'vitest';

import { FIELD_IDS } from '../types';

import { ganttMoveUpdates } from './BoardGanttView';

const start = new Date(2026, 11, 7);
const end = new Date(2026, 11, 18);

describe('ganttMoveUpdates (#6306)', () => {
  it('saves the end of a resized bar on a view without its own end field', () => {
    expect(ganttMoveUpdates({ dateFieldId: FIELD_IDS.DUE_DATE }, start, end)).toEqual([
      [FIELD_IDS.DUE_DATE, '2026-12-07'],
      [FIELD_IDS.END_DATE, '2026-12-18'],
    ]);
  });

  it('uses the end field a view names', () => {
    expect(
      ganttMoveUpdates({ dateFieldId: 'field-start', endDateFieldId: 'field-stop' }, start, end)
    ).toEqual([
      ['field-start', '2026-12-07'],
      ['field-stop', '2026-12-18'],
    ]);
  });

  it('writes only the start when there is no end', () => {
    expect(ganttMoveUpdates(null, start, null)).toEqual([[FIELD_IDS.DUE_DATE, '2026-12-07']]);
  });
});
