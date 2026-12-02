import { getBoardDoneStatusId } from '@gruenerator/shared/utils';
import { describe, expect, it } from 'vitest';

import { FIELD_IDS, parseAssignees, type SelectOption } from '../types';

import { parseNextcloudDeckExport } from './importDeck';
import { BoardImportError } from './buildBoard';

// Form des Deck-Exports („Board exportieren"), Inhalte erfunden.
function deckExport() {
  return {
    boards: [
      {
        id: 7,
        title: 'Wahlkampf Ortsverband',
        owner: 'alice',
        color: '0082c9',
        archived: false,
        labels: [
          { id: 1, title: 'Presse', color: '31CC7C', boardId: 7, cardId: null },
          { id: 2, title: 'Dringend', color: 'nope', boardId: 7, cardId: null },
        ],
        acl: [{ id: 3, participant: 'bob', type: 0, permissionEdit: true }],
        stacks: {
          '20': {
            id: 20,
            title: 'In Arbeit',
            order: 2,
            deletedAt: 0,
            cards: [
              {
                id: 101,
                title: 'Flyer drucken',
                description: '**Auflage** 500',
                order: 1,
                archived: false,
                done: '2026-09-23T16:27:02+00:00',
                duedate: null,
                deletedAt: 0,
                createdAt: 1758640000,
                labels: [{ id: 1, title: 'Presse', color: '31CC7C' }],
                assignedUsers: [
                  { participant: { uid: 'alice', displayname: 'Alice A.', type: 0 } },
                  { participant: { uid: 'bob', displayname: '', type: 0 } },
                ],
              },
              {
                id: 102,
                title: 'Gelöscht',
                order: 0,
                deletedAt: 1758640000,
              },
            ],
          },
          '10': {
            id: 10,
            title: 'Ideen',
            order: 1,
            deletedAt: 0,
            cards: [
              { id: 104, title: 'Zweite', order: 5, duedate: '2026-11-02T07:00:00+00:00' },
              {
                id: 103,
                title: 'Erste',
                order: 0,
                archived: true,
                labels: [{ id: 2, title: 'Dringend' }],
              },
            ],
          },
          '30': { id: 30, title: 'Weg', order: 0, deletedAt: 1758640000, cards: [] },
        },
      },
    ],
  };
}

function statusOptions(fields: { id: string; typeOptions: Record<string, unknown> }[]) {
  return fields.find((f) => f.id === FIELD_IDS.STATUS)?.typeOptions.options as SelectOption[];
}

describe('parseNextcloudDeckExport', () => {
  it('bildet Stacks, Karten, Labels und Erledigt ab', () => {
    const [board] = parseNextcloudDeckExport(deckExport(), 'user-1');
    expect(board.title).toBe('Wahlkampf Ortsverband');

    const options = statusOptions(board.structure.fields);
    expect(options.map((o) => o.name)).toEqual(['Ideen', 'In Arbeit', 'Erledigt']);
    expect(getBoardDoneStatusId(board.structure.fields)).toBe('status-deck-done');

    const labels = board.structure.fields.find((f) => f.id === FIELD_IDS.LABELS)?.typeOptions
      .options as SelectOption[];
    expect(labels[0]).toMatchObject({ id: 'label-deck-1', name: 'Presse', color: '#31CC7C' });
    expect(labels[1].color).toMatch(/^#/);

    expect(board.structure.rows.map((r) => r.cells[FIELD_IDS.TITLE])).toEqual([
      'Erste',
      'Zweite',
      'Flyer drucken',
    ]);
    expect(board.cardCount).toBe(3);

    const [erste, zweite, flyer] = board.structure.rows;
    expect(erste.archivedAt).toBeTruthy();
    expect(erste.cells[FIELD_IDS.LABELS]).toEqual(['label-deck-2']);
    expect(zweite.cells[FIELD_IDS.DUE_DATE]).toMatch(/^2026-11-0[12]$/);
    expect(zweite.archivedAt).toBeUndefined();

    expect(flyer.cells[FIELD_IDS.STATUS]).toBe('status-deck-done');
    expect(flyer.statusBeforeDone).toBe('status-deck-20');
    expect(flyer.cells[FIELD_IDS.DESCRIPTION]).toBe('**Auflage** 500');
    expect(flyer.createdBy).toBe('user-1');
    expect(parseAssignees(flyer.cells[FIELD_IDS.ASSIGNEE]).map((a) => [a.id, a.name])).toEqual([
      ['', 'Alice A.'],
      ['', 'bob'],
    ]);
  });

  it('nimmt einen vorhandenen Erledigt-Stack statt eine Spalte anzuhängen', () => {
    const data = deckExport();
    data.boards[0].stacks['20'].title = 'Erledigt';
    const [board] = parseNextcloudDeckExport(data, 'user-1');
    expect(statusOptions(board.structure.fields).map((o) => o.name)).toEqual(['Ideen', 'Erledigt']);
    const flyer = board.structure.rows.find((r) => r.id === 'row-deck-101');
    expect(flyer?.cells[FIELD_IDS.STATUS]).toBe('status-deck-20');
    expect(flyer?.statusBeforeDone).toBeUndefined();
  });

  it('liest ein einzelnes Board mit Stacks als Liste (Deck-API)', () => {
    const [board] = parseNextcloudDeckExport(
      { title: 'API', stacks: [{ id: 1, title: 'Offen', cards: [{ id: 5, title: 'A' }] }] },
      'user-1'
    );
    expect(board.cardCount).toBe(1);
    expect(statusOptions(board.structure.fields).map((o) => o.name)).toEqual(['Offen']);
  });

  it('lehnt fremdes JSON ab', () => {
    expect(() => parseNextcloudDeckExport({ foo: 1 }, 'u')).toThrow(BoardImportError);
    expect(() => parseNextcloudDeckExport({ boards: [] }, 'u')).toThrow(BoardImportError);
  });
});
