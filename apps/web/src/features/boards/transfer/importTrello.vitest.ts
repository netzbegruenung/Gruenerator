import { getBoardDoneStatusId } from '@gruenerator/shared/utils';
import { describe, expect, it } from 'vitest';

import { FIELD_IDS, parseAssignees, parseChecklists, type SelectOption } from '../types';

import { BoardImportError } from './buildBoard';
import { parseTrelloExport } from './importTrello';
import { parseWekanExport } from './importWekan';

const options = (fields: { id: string; typeOptions: Record<string, unknown> }[], id: string) =>
  fields.find((f) => f.id === id)?.typeOptions.options as SelectOption[];

// Form des Trello-JSON-Exports, Inhalte erfunden; Ids beginnen wie bei Trello mit dem Zeitstempel.
function trelloExport() {
  return {
    id: '6750a0000000000000000001',
    name: 'Kampagne',
    lists: [
      { id: 'L2', name: 'Doing', closed: false, pos: 2 },
      { id: 'L1', name: 'To Do', closed: false, pos: 1 },
      { id: 'L9', name: 'Alt', closed: true, pos: 9 },
    ],
    labels: [
      { id: 'lab1', name: 'Presse', color: 'green' },
      { id: 'lab2', name: '', color: 'red_dark' },
    ],
    members: [{ id: 'm1', fullName: 'Alex Beispiel', username: 'alex' }],
    cards: [
      {
        id: '6750a0000000000000000010',
        name: 'Plakate',
        desc: 'A3',
        closed: false,
        idList: 'L2',
        pos: 1,
        due: '2026-12-10T11:00:00.000Z',
        dueComplete: true,
        idLabels: ['lab1', 'lab2'],
        idMembers: ['m1'],
      },
      { id: '6750a0000000000000000011', name: 'Idee', idList: 'L1', pos: 5, closed: false },
      { id: '6750a0000000000000000012', name: 'Weg', idList: 'L9', pos: 1, closed: false },
      { id: '6750a0000000000000000013', name: 'Archiviert', idList: 'L1', pos: 6, closed: true },
    ],
    checklists: [
      {
        id: 'c1',
        name: 'Schritte',
        idCard: '6750a0000000000000000010',
        pos: 1,
        checkItems: [
          { id: 'i2', name: 'Drucken', pos: 2, state: 'incomplete' },
          { id: 'i1', name: 'Entwurf', pos: 1, state: 'complete' },
        ],
      },
    ],
  };
}

describe('parseTrelloExport', () => {
  it('bildet Listen, Karten, Labels, Checklisten und Erledigt ab', () => {
    const [board] = parseTrelloExport(trelloExport(), 'user-1');
    expect(board.title).toBe('Kampagne');
    expect(options(board.structure.fields, FIELD_IDS.STATUS).map((o) => o.name)).toEqual([
      'To Do',
      'Doing',
      'Erledigt',
    ]);
    expect(getBoardDoneStatusId(board.structure.fields)).toBe('status-trello-done');

    const labels = options(board.structure.fields, FIELD_IDS.LABELS);
    expect(labels.map((l) => [l.name, l.color])).toEqual([
      ['Presse', '#61bd4f'],
      ['red_dark', '#eb5a46'],
    ]);

    const rows = board.structure.rows;
    expect(rows.map((r) => r.cells[FIELD_IDS.TITLE])).toEqual([
      'Idee',
      'Archiviert',
      'Weg',
      'Plakate',
    ]);
    const [idee, archiviert, weg, plakate] = rows;
    expect(idee.archivedAt).toBeUndefined();
    expect(archiviert.archivedAt).toBeTruthy();
    // Karte aus archivierter Liste: archiviert in der ersten Spalte.
    expect(weg.archivedAt).toBeTruthy();
    expect(weg.cells[FIELD_IDS.STATUS]).toBe('status-trello-L1');

    expect(plakate.cells[FIELD_IDS.STATUS]).toBe('status-trello-done');
    expect(plakate.statusBeforeDone).toBe('status-trello-L2');
    expect(plakate.cells[FIELD_IDS.DUE_DATE]).toBe('2026-12-10');
    expect(plakate.cells[FIELD_IDS.LABELS]).toEqual(['label-trello-lab1', 'label-trello-lab2']);
    expect(parseAssignees(plakate.cells[FIELD_IDS.ASSIGNEE]).map((a) => a.name)).toEqual([
      'Alex Beispiel',
    ]);
    expect(plakate.createdAt).toBe(new Date(0x6750a000 * 1000).toISOString());

    const [checklist] = parseChecklists(plakate.cells[FIELD_IDS.CHECKLIST]);
    expect(checklist.title).toBe('Schritte');
    expect(checklist.items.map((i) => [i.text, i.done])).toEqual([
      ['Entwurf', true],
      ['Drucken', false],
    ]);
    expect(idee.cells[FIELD_IDS.CHECKLIST]).toBeUndefined();
  });

  it('lehnt fremdes JSON ab', () => {
    expect(() => parseTrelloExport({ name: 'x' }, 'u')).toThrow(BoardImportError);
  });
});

describe('parseWekanExport', () => {
  it('bildet Listen, Karten, Labels, Checklisten und Personen ab', () => {
    const [board] = parseWekanExport(
      {
        _format: 'wekan-board-1.0.0',
        _id: 'b1',
        title: 'Ortsverband',
        labels: [{ _id: 'w1', name: 'Wichtig', color: 'orange' }],
        lists: [
          { _id: 'l2', title: 'Fertig', sort: 2 },
          { _id: 'l1', title: 'Offen', sort: 1, archived: false },
        ],
        cards: [
          {
            _id: 'k1',
            title: 'Satzung lesen',
            description: 'bis Freitag',
            listId: 'l1',
            sort: 0,
            dueAt: { $date: '2026-12-04T09:00:00.000Z' },
            createdAt: '2026-11-01T10:00:00.000Z',
            labelIds: ['w1'],
            members: ['u1'],
            assignees: ['u1', 'u2'],
          },
        ],
        checklists: [{ _id: 'cl1', cardId: 'k1', title: 'Teile', sort: 0 }],
        checklistItems: [
          { _id: 'it1', checklistId: 'cl1', title: 'Teil 1', isFinished: true, sort: 0 },
        ],
        users: [
          { _id: 'u1', username: 'kim', profile: { fullname: 'Kim K.' } },
          { _id: 'u2', username: 'sam' },
        ],
      },
      'user-1'
    );
    expect(options(board.structure.fields, FIELD_IDS.STATUS).map((o) => o.name)).toEqual([
      'Offen',
      'Fertig',
    ]);
    const [card] = board.structure.rows;
    expect(card.cells[FIELD_IDS.DUE_DATE]).toBe('2026-12-04');
    expect(card.createdAt).toBe('2026-11-01T10:00:00.000Z');
    expect(card.cells[FIELD_IDS.LABELS]).toEqual(['label-wekan-w1']);
    expect(parseAssignees(card.cells[FIELD_IDS.ASSIGNEE]).map((a) => a.name)).toEqual([
      'Kim K.',
      'sam',
    ]);
    expect(parseChecklists(card.cells[FIELD_IDS.CHECKLIST])[0].items[0]).toMatchObject({
      text: 'Teil 1',
      done: true,
    });
  });
});
