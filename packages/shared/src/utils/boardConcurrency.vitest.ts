import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  dedupeBoardEntries,
  getBoardDoneStatusId,
  removeBoardEntry,
  replaceBoardEntry,
  withExplicitBoardDone,
} from './boardCards.js';
import { applyBoardOps, type BoardDocJson } from './boardOps.js';

const ctx = { userId: 'u1', now: '2026-12-16T10:00:00.000Z' };

/** An old board: no option carries `isDone`, "Erledigt" is done by its name alone. */
function legacyBoard(): BoardDocJson {
  return {
    fields: [
      {
        id: 'field-status',
        name: 'Status',
        type: 'singleSelect',
        typeOptions: {
          options: [
            { id: 'status-1', name: 'Offen' },
            { id: 'status-2', name: 'Erledigt' },
          ],
        },
      },
    ],
    rows: [],
    views: [],
  };
}

describe('renaming a legacy done column (#6680)', () => {
  it('keeps the done column when it is renamed to a name the rule does not know', () => {
    const result = applyBoardOps(
      legacyBoard(),
      [{ op: 'update_column', column: 'Erledigt', name: 'Abgeschlossen ✓' }],
      ctx
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(getBoardDoneStatusId(result.state.fields)).toBe('status-2');
  });

  it('does not make another column done by renaming it to "Fertig"', () => {
    const result = applyBoardOps(
      legacyBoard(),
      [{ op: 'update_column', column: 'Offen', name: 'Fertig' }],
      ctx
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(getBoardDoneStatusId(result.state.fields)).toBe('status-2');
  });

  it('a colour change alone leaves the options as they were', () => {
    const result = applyBoardOps(
      legacyBoard(),
      [{ op: 'update_column', column: 'Offen', color: '#8da4bf' }],
      ctx
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const options = (result.state.fields[0]?.typeOptions as { options: object[] }).options;
    expect(options[1]).toEqual({ id: 'status-2', name: 'Erledigt' });
  });

  it('withExplicitBoardDone leaves a board that already marks its done column alone', () => {
    const options = [
      { id: 'a', name: 'Erledigt' },
      { id: 'b', name: 'Veröffentlicht', isDone: true },
    ];
    expect(withExplicitBoardDone(options)).toEqual(options);
  });

  it('withExplicitBoardDone marks every option false on a board without a done column', () => {
    expect(withExplicitBoardDone([{ id: 'a', name: 'Offen' }])).toEqual([
      { id: 'a', name: 'Offen', isDone: false },
    ]);
  });
});

/** Two clients that have synced, then change offline and merge both ways. */
function twoClients() {
  const a = new Y.Doc();
  const b = new Y.Doc();
  a.getArray('rows').push([
    { id: 'r1', title: 'Plakate' },
    { id: 'r2', title: 'Flyer' },
  ]);
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  const merge = () => {
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  };
  return { a, b, merge };
}

const ids = (doc: Y.Doc) =>
  (doc.getArray('rows').toJSON() as Array<{ id: string }>).map((r) => r.id);

describe('concurrent replace of the same row (#6681)', () => {
  it('Yjs keeps both inserts: two rows with one id, the same on both clients', () => {
    const { a, b, merge } = twoClients();
    replaceBoardEntry(a.getArray('rows'), 'r1', { id: 'r1', title: 'von A' });
    replaceBoardEntry(b.getArray('rows'), 'r1', { id: 'r1', title: 'von B' });
    merge();
    expect(ids(a)).toEqual(['r1', 'r1', 'r2']);
    expect(a.getArray('rows').toJSON()).toEqual(b.getArray('rows').toJSON());
  });

  it('readers see one row per id, and both clients see the same one', () => {
    const { a, b, merge } = twoClients();
    replaceBoardEntry(a.getArray('rows'), 'r1', { id: 'r1', title: 'von A' });
    replaceBoardEntry(b.getArray('rows'), 'r1', { id: 'r1', title: 'von B' });
    merge();
    const seenByA = dedupeBoardEntries(a.getArray('rows').toJSON());
    expect(seenByA.map((r) => (r as { id: string }).id)).toEqual(['r1', 'r2']);
    expect(seenByA).toEqual(dedupeBoardEntries(b.getArray('rows').toJSON()));
  });

  it('the next replace of that row heals the board', () => {
    const { a, b, merge } = twoClients();
    replaceBoardEntry(a.getArray('rows'), 'r1', { id: 'r1', title: 'von A' });
    replaceBoardEntry(b.getArray('rows'), 'r1', { id: 'r1', title: 'von B' });
    merge();
    replaceBoardEntry(a.getArray('rows'), 'r1', { id: 'r1', title: 'danach' });
    merge();
    expect(b.getArray('rows').toJSON()).toEqual([
      { id: 'r1', title: 'danach' },
      { id: 'r2', title: 'Flyer' },
    ]);
  });

  it('removing a duplicated row removes every copy', () => {
    const { a, b, merge } = twoClients();
    replaceBoardEntry(a.getArray('rows'), 'r1', { id: 'r1', title: 'von A' });
    replaceBoardEntry(b.getArray('rows'), 'r1', { id: 'r1', title: 'von B' });
    merge();
    removeBoardEntry(a.getArray('rows'), 'r1');
    expect(ids(a)).toEqual(['r2']);
  });

  it('replaceBoardEntry appends a missing id only when asked', () => {
    const { a } = twoClients();
    expect(replaceBoardEntry(a.getArray('rows'), 'r9', { id: 'r9' })).toBe(false);
    expect(replaceBoardEntry(a.getArray('rows'), 'r9', { id: 'r9' }, true)).toBe(true);
    expect(ids(a)).toEqual(['r1', 'r2', 'r9']);
  });
});
