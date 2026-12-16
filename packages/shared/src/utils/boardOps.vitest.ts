import { describe, expect, it } from 'vitest';

import { BOARD_LABEL_COLORS, getBoardDoneStatusId } from './boardCards.js';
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

  describe('columns', () => {
    const options = (s: BoardDocJson) =>
      (
        s.fields.find((f) => f.id === 'field-status')?.typeOptions as {
          options: Array<{ id: string; name: string; color?: string; isDone?: boolean }>;
        }
      ).options;
    const statusOf = (s: BoardDocJson, id: string) =>
      s.rows.find((r) => r.id === id)?.cells['field-status'];

    it('update_column renames by name', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'update_column', column: 'offen', name: 'Zu tun', color: '#8da4bf' }],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(options(result.state)[0]).toMatchObject({
        id: 's-todo',
        name: 'Zu tun',
        color: '#8da4bf',
      });
      expect(result.changed.fields).toEqual([1]);
    });

    it('update_column refuses a colour outside the palette', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'update_column', column: 's-todo', color: '#ff0000' }],
        ctx
      );
      expect(result).toMatchObject({ ok: false, code: 'invalid' });
    });

    it('update_column refuses an unknown column', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'update_column', column: 'Gibt es nicht', name: 'X' }],
        ctx
      );
      expect(result).toMatchObject({ ok: false, code: 'unknown_column' });
    });

    it('move_column reorders options', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'move_column', column: 'Erledigt', position: 0 }],
        ctx
      );
      expect(result.ok && columnNames(result.state)).toEqual(['Erledigt', 'Offen']);
      const clamped = applyBoardOps(
        board(),
        [{ op: 'move_column', column: 'Offen', position: 99 }],
        ctx
      );
      expect(clamped.ok && columnNames(clamped.state)).toEqual(['Erledigt', 'Offen']);
    });

    it('set_done_column marks exactly one', () => {
      const result = applyBoardOps(board(), [{ op: 'set_done_column', column: 'Offen' }], ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(options(result.state).map((o) => o.isDone)).toEqual([true, false]);
      expect(getBoardDoneStatusId(result.state.fields)).toBe('s-todo');
    });

    it('set_done_column null clears all', () => {
      const result = applyBoardOps(board(), [{ op: 'set_done_column', column: null }], ctx);
      expect(result.ok && options(result.state).map((o) => o.isDone)).toEqual([false, false]);
      expect(result.ok && getBoardDoneStatusId(result.state.fields)).toBeNull();
    });

    it('delete_column of an empty column', () => {
      const result = applyBoardOps(board(), [{ op: 'delete_column', column: 'Erledigt' }], ctx);
      expect(result.ok && columnNames(result.state)).toEqual(['Offen']);
      expect(result.ok && result.changed.rows).toEqual([]);
    });

    it('delete_column with cards needs moveCardsTo', () => {
      const result = applyBoardOps(board(), [{ op: 'delete_column', column: 'Offen' }], ctx);
      expect(result).toMatchObject({ ok: false, code: 'not_empty' });
      expect(!result.ok && result.refusal).toContain('1 Karte');
    });

    it('delete_column moves cards to the target', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'delete_column', column: 'Offen', moveCardsTo: 'Erledigt' }],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(columnNames(result.state)).toEqual(['Erledigt']);
      expect(statusOf(result.state, 'r1')).toBe('s-done');
      expect(result.state.rows[0]).toMatchObject({ statusBeforeDone: 's-todo' });
      expect(result.changed.rows).toEqual(['r1']);
    });

    it('delete_column refuses moving cards into the deleted column itself', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'delete_column', column: 'Offen', moveCardsTo: 's-todo' }],
        ctx
      );
      expect(result).toMatchObject({ ok: false, code: 'invalid' });
    });

    it('delete_column of the done column leaves no done column', () => {
      const input = board();
      const status = input.fields[1]!.typeOptions as { options: Array<Record<string, unknown>> };
      status.options.push({ id: 's-legacy', name: 'Erledigt', color: '#8da4bf' });
      const result = applyBoardOps(input, [{ op: 'delete_column', column: 's-done' }], ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(columnNames(result.state)).toEqual(['Offen', 'Erledigt']);
      expect(getBoardDoneStatusId(result.state.fields)).toBeNull();
    });
  });

  describe('cards', () => {
    it('archive_card sets archivedAt', () => {
      const result = applyBoardOps(board(), [{ op: 'archive_card', cardId: 'r1' }], ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.rows[0]).toMatchObject({ archivedAt: ctx.now });
      expect(result.changed.rows).toEqual(['r1']);
      expect(result.results[0]?.note).toBe('Karte „Plakate" archiviert.');
    });

    it('restore_card clears it', () => {
      const input = board();
      Object.assign(input.rows[0]!, { archivedAt: 'früher' });
      const result = applyBoardOps(input, [{ op: 'restore_card', cardId: 'r1' }], ctx);
      expect(result.ok && 'archivedAt' in result.state.rows[0]!).toBe(false);
      expect(result.ok && result.changed.rows).toEqual(['r1']);
    });

    it('delete_card removes the row', () => {
      const result = applyBoardOps(
        board(),
        [
          { op: 'archive_card', cardId: 'r1' },
          { op: 'delete_card', cardId: 'r1' },
        ],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.rows).toEqual([]);
      expect(result.changed.rowsRemoved).toEqual(['r1']);
      expect(result.changed.rows).toEqual([]);
    });

    it('ops refuse unknown card id and write nothing', () => {
      const input = board();
      const result = applyBoardOps(
        input,
        [
          { op: 'add_column', name: 'Neu' },
          { op: 'archive_card', cardId: 'nope' },
        ],
        ctx
      );
      expect(result).toMatchObject({ ok: false, code: 'unknown_card', opIndex: 1 });
      expect(columnNames(input)).toEqual(['Offen', 'Erledigt']);
    });
  });

  describe('labels, checklists, linked documents', () => {
    function withLabels(): BoardDocJson {
      const b = board();
      b.fields.push({
        id: 'field-labels',
        name: 'Labels',
        type: 'multiSelect',
        typeOptions: { options: [{ id: 'l-urgent', name: 'Dringend', color: '#7c9885' }] },
        order: 4,
      });
      return b;
    }
    const labelOptions = (s: BoardDocJson) =>
      (
        s.fields.find((f) => f.id === 'field-labels')?.typeOptions as {
          options: Array<{ id: string; name: string; color: string }>;
        }
      ).options;
    const cell = (s: BoardDocJson, key: string) => s.rows[0]?.cells[key];

    it('set_labels creates a missing label once', () => {
      const result = applyBoardOps(
        withLabels(),
        [
          { op: 'set_labels', cardId: 'r1', labels: ['dringend', 'Presse'], mode: 'add' },
          { op: 'set_labels', cardId: 'r1', labels: ['presse'], mode: 'add' },
        ],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const options = labelOptions(result.state);
      expect(options.map((o) => o.name)).toEqual(['Dringend', 'Presse']);
      expect(options[1]?.color).toBe('#c9a0a0');
      expect(cell(result.state, 'field-labels')).toEqual(['l-urgent', options[1]?.id]);
      expect(result.changed.fields).toEqual([2]);
      expect(result.changed.rows).toEqual(['r1']);
    });

    it('set_labels remove', () => {
      const input = withLabels();
      input.rows[0]!.cells['field-labels'] = ['l-urgent'];
      const result = applyBoardOps(
        input,
        [{ op: 'set_labels', cardId: 'r1', labels: ['Dringend', 'Unbekannt'], mode: 'remove' }],
        ctx
      );
      expect(result.ok && cell(result.state, 'field-labels')).toEqual([]);
      expect(result.ok && labelOptions(result.state)).toHaveLength(1);
    });

    it('add_checklist_item creates the group', () => {
      const result = applyBoardOps(
        board(),
        [
          { op: 'add_checklist_item', cardId: 'r1', text: 'Druckerei anrufen' },
          { op: 'add_checklist_item', cardId: 'r1', text: 'Abholen' },
        ],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const groups = JSON.parse(cell(result.state, 'field-checklist') as string) as Array<{
        title: string;
        items: Array<{ id: string; text: string; done: boolean }>;
      }>;
      expect(groups).toHaveLength(1);
      expect(groups[0]?.title).toBe('Checkliste');
      expect(groups[0]?.items.map((i) => [i.text, i.done])).toEqual([
        ['Druckerei anrufen', false],
        ['Abholen', false],
      ]);
      expect(result.results[0]?.id).toBe(groups[0]?.items[0]?.id);
    });

    it('set_checklist_item done stamps doneBy', () => {
      const input = board();
      input.rows[0]!.cells['field-checklist'] = JSON.stringify([
        { id: 'cl-1', title: 'Checkliste', items: [{ id: 'cli-1', text: 'A', done: false }] },
      ]);
      const done = applyBoardOps(
        input,
        [{ op: 'set_checklist_item', cardId: 'r1', itemId: 'cli-1', done: true }],
        ctx
      );
      expect(done.ok).toBe(true);
      if (!done.ok) return;
      const item = (
        JSON.parse(cell(done.state, 'field-checklist') as string) as Array<{
          items: Array<Record<string, unknown>>;
        }>
      )[0]?.items[0];
      expect(item).toEqual({ id: 'cli-1', text: 'A', done: true, doneBy: 'u1', doneAt: ctx.now });
      const undone = applyBoardOps(
        done.state,
        [{ op: 'set_checklist_item', cardId: 'r1', itemId: 'cli-1', done: false }],
        ctx
      );
      const back = (
        JSON.parse(
          cell(undone.ok ? undone.state : done.state, 'field-checklist') as string
        ) as Array<{
          items: Array<Record<string, unknown>>;
        }>
      )[0]?.items[0];
      expect(back).toEqual({ id: 'cli-1', text: 'A', done: false });
    });

    it('set_checklist_item refuses an unknown item', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'set_checklist_item', cardId: 'r1', itemId: 'nope', done: true }],
        ctx
      );
      expect(result).toMatchObject({ ok: false, code: 'invalid' });
    });

    it('link_document ignores duplicates', () => {
      const result = applyBoardOps(
        board(),
        [
          { op: 'link_document', cardId: 'r1', documentId: 'd1', title: 'Rede' },
          { op: 'link_document', cardId: 'r1', documentId: 'd1', title: 'Rede' },
        ],
        ctx
      );
      expect(result.ok && JSON.parse(cell(result.state, 'field-linked-docs') as string)).toEqual([
        { id: 'd1', title: 'Rede' },
      ]);
      const unlinked = applyBoardOps(
        result.ok ? result.state : board(),
        [{ op: 'unlink_document', cardId: 'r1', documentId: 'd1' }],
        ctx
      );
      expect(
        unlinked.ok && JSON.parse(cell(unlinked.state, 'field-linked-docs') as string)
      ).toEqual([]);
    });
  });
  describe('fields and views', () => {
    it('add_field singleSelect with options', () => {
      const result = applyBoardOps(
        board(),
        [
          {
            op: 'add_field',
            name: 'Priorität',
            fieldType: 'singleSelect',
            options: ['Hoch', 'Niedrig'],
          },
        ],
        ctx
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const field = result.state.fields[2] as {
        id: string;
        name: string;
        type: string;
        order: number;
        typeOptions: { options: Array<{ id: string; name: string; color: string }> };
      };
      expect(field.id).toMatch(/^field-priorita-t-[a-z0-9]{5}$/);
      expect(field).toMatchObject({ name: 'Priorität', type: 'singleSelect', order: 2 });
      expect(field.typeOptions.options.map((o) => o.name)).toEqual(['Hoch', 'Niedrig']);
      expect(field.typeOptions.options[0]?.color).toBe(BOARD_LABEL_COLORS[0]);
      expect(field.typeOptions.options[1]?.id).toMatch(/^opt-niedrig-/);
      expect(result.changed.fields).toEqual([2]);
      expect(result.results[0]).toMatchObject({ note: 'Feld „Priorität" angelegt.', id: field.id });
    });

    it('add_field of an existing name changes nothing and says so', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'add_field', name: 'status', fieldType: 'text' }],
        ctx
      );
      expect(result.ok && result.changed.fields).toEqual([]);
      expect(result.ok && result.results[0]?.note).toBe('Feld „status" gibt es schon.');
    });

    it('add_view calendar binds the due date field', () => {
      const result = applyBoardOps(board(), [{ op: 'add_view', layout: 'calendar' }], ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.changed.views).toBe(true);
      const view = result.state.views[0] as Record<string, unknown>;
      expect(view).toMatchObject({
        name: 'Kalender',
        layout: 'calendar',
        dateFieldId: 'field-due-date',
        filters: [],
        sorts: [],
        fieldSettings: [
          { fieldId: 'field-title', visible: true },
          { fieldId: 'field-status', visible: true },
        ],
      });
      expect(view['groupByFieldId']).toBeUndefined();
      expect(view['id']).toMatch(/^view-calendar-/);
    });

    it('add_view kanban groups by status', () => {
      const result = applyBoardOps(
        board(),
        [{ op: 'add_view', layout: 'kanban', name: 'Team' }],
        ctx
      );
      expect(result.ok && result.state.views[0]).toMatchObject({
        name: 'Team',
        layout: 'kanban',
        groupByFieldId: 'field-status',
      });
      expect(result.ok && result.results[0]?.note).toBe('Ansicht „Team" angelegt.');
    });
  });
});
