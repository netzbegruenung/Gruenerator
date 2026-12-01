import { describe, expect, it } from 'vitest';

import { FIELD_IDS, type SelectOption } from '../types';

import { boardToDeckCsv, boardToDeckJson, encodeUtf16le } from './exportDeck';
import { parseNextcloudDeckExport } from './importDeck';

// Ein Board, wie es der Import aus einem Deck-Export baut (Inhalte erfunden).
function importedBoard() {
  const [board] = parseNextcloudDeckExport(
    {
      boards: [
        {
          id: 7,
          title: 'Wahlkampf',
          labels: [
            { id: 1, title: 'Presse', color: '31CC7C' },
            { id: 2, title: 'Dringend', color: 'E9322D' },
          ],
          stacks: {
            '10': {
              id: 10,
              title: 'Ideen',
              order: 0,
              cards: [
                {
                  id: 1,
                  title: 'Infostand "Markt"',
                  description: 'Tisch\nund Schirm',
                  order: 0,
                  duedate: '2026-12-12T09:00:00+01:00',
                  labels: [{ id: 2, title: 'Dringend' }],
                  assignedUsers: [{ participant: { uid: 'a', displayname: 'Alice A.' } }],
                },
                { id: 2, title: 'Alt', order: 1, archived: true },
              ],
            },
            '20': {
              id: 20,
              title: 'In Arbeit',
              order: 1,
              cards: [
                {
                  id: 3,
                  title: 'Flyer',
                  order: 0,
                  done: '2026-09-23T16:27:02+00:00',
                  labels: [{ id: 1, title: 'Presse' }],
                },
              ],
            },
          },
        },
      ],
    },
    'user-1'
  );
  return board;
}

const NOW = new Date(2026, 10, 30, 12, 0, 0);

describe('boardToDeckJson', () => {
  it('liefert die Felder, die Decks Importer liest, mit ATOM-Daten', () => {
    const { structure } = importedBoard();
    const json = boardToDeckJson(structure, 'Wahlkampf', NOW);
    const board = json.boards[0];
    expect(board).toMatchObject({ title: 'Wahlkampf', archived: false, deletedAt: 0, acl: [] });
    const stacks = Object.values(board.stacks);
    expect(stacks.map((s) => s.title)).toEqual(['Ideen', 'In Arbeit', 'Erledigt']);

    const cards = stacks.flatMap((s) => s.cards);
    const atom = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
    const infostand = cards.find((c) => c.title === 'Infostand "Markt"');
    expect(infostand?.duedate).toMatch(atom);
    expect(infostand?.duedate?.slice(0, 10)).toBe('2026-12-12');
    expect(infostand?.labels.map((l) => l.title)).toEqual(['Dringend']);
    expect(infostand?.assignedUsers).toEqual([]);
    expect(cards.find((c) => c.title === 'Alt')?.archived).toBe(true);
    const flyer = cards.find((c) => c.title === 'Flyer');
    expect(flyer?.done).toMatch(atom);
    expect(cards.filter((c) => c.done)).toHaveLength(1);
  });

  it('überlebt den Rundlauf durch den eigenen Import', () => {
    const original = importedBoard();
    const json = JSON.parse(JSON.stringify(boardToDeckJson(original.structure, 'Wahlkampf', NOW)));
    const [again] = parseNextcloudDeckExport(json, 'user-1');

    const titles = (b: typeof original) =>
      b.structure.rows.map((r) => [
        r.cells[FIELD_IDS.TITLE],
        r.cells[FIELD_IDS.DESCRIPTION],
        r.cells[FIELD_IDS.DUE_DATE],
        !!r.archivedAt,
      ]);
    expect(titles(again)).toEqual(titles(original));
    const names = (b: typeof original, id: string) =>
      (b.structure.fields.find((f) => f.id === id)?.typeOptions.options as SelectOption[]).map(
        (o) => o.name
      );
    expect(names(again, FIELD_IDS.STATUS)).toEqual(names(original, FIELD_IDS.STATUS));
    expect(names(again, FIELD_IDS.LABELS)).toEqual(names(original, FIELD_IDS.LABELS));
  });

  it('sammelt Karten ohne bekannten Status in „Ohne Status"', () => {
    const { structure } = importedBoard();
    structure.rows[0].cells[FIELD_IDS.STATUS] = 'status-gibts-nicht';
    const stacks = Object.values(boardToDeckJson(structure, 'X', NOW).boards[0].stacks);
    expect(stacks.at(-1)?.title).toBe('Ohne Status');
    expect(stacks.at(-1)?.cards.map((c) => c.title)).toEqual(['Infostand "Markt"']);
  });
});

describe('boardToDeckCsv', () => {
  it('schreibt Decks Spalten tab-getrennt, alles gequotet, CRLF', () => {
    const csv = boardToDeckCsv(importedBoard().structure);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      '"Titel der Karte"\t"Beschreibung"\t"Listenname"\t"Schlagworte"\t"Zugewiesene Benutzer"\t"Fälligkeitsdatum"\t"Erstellt"\t"Geändert"'
    );
    expect(csv.endsWith('\r\n')).toBe(true);
    const infostand = lines[1].split('\t');
    expect(infostand.slice(0, 5)).toEqual([
      '"Infostand ""Markt"""',
      '"Tisch\nund Schirm"',
      '"Ideen"',
      '"Dringend"',
      '"Alice A."',
    ]);
    expect(infostand[5]).toMatch(/^"2026-12-12T00:00:00[+-]\d{2}:\d{2}"$/);
  });

  it('kodiert UTF-16LE mit BOM', () => {
    expect([...encodeUtf16le('Ä')]).toEqual([0xff, 0xfe, 0xc4, 0x00]);
  });
});
