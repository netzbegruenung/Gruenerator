import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';

import { FIELD_IDS, parseAssignees, type Field, type SelectOption } from '../types';
import { DEFAULT_FIELDS } from '../utils/boardDefaults';

import { BoardImportError } from './buildBoard';
import { boardToDeckCsv, encodeUtf16le } from './exportDeck';
import {
  guessMapping,
  looksLikeTaskList,
  parseDueCell,
  readTable,
  tableToBoard,
} from './importTable';

const statusNames = (fields: Field[]) =>
  (fields.find((f) => f.id === FIELD_IDS.STATUS)?.typeOptions.options as SelectOption[]).map(
    (o) => o.name
  );

const bytesOf = (text: string) => new TextEncoder().encode(text);

describe('readTable + guessMapping', () => {
  it('liest Semikolon-CSV aus deutschem Excel (Windows-1252) mit Planner-Kopfzeilen', async () => {
    const text =
      'Aufgabenname;Bucketname;Fortschritt;Zugewiesen zu;Fälligkeitsdatum;Bezeichnungen\n' +
      '"Flyer; drucken";Druck;Abgeschlossen;Kim K.;05.12.2026;Presse\n' +
      'Stand planen;Vorbereitung;In Bearbeitung;"Kim K.; Sam S.";;\n';
    // „ä" als Windows-1252-Byte 0xE4, wie Excel unter Windows speichert.
    const latin1 = Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
    const table = await readTable(latin1);
    expect(table.headers[4]).toBe('Fälligkeitsdatum');
    const mapping = guessMapping(table.headers);
    expect(mapping).toMatchObject({
      title: 0,
      status: 1,
      done: 2,
      assignees: 3,
      due: 4,
      labels: 5,
    });

    const board = tableToBoard(table, mapping, 'Planner', 'user-1');
    expect(statusNames(board.structure.fields)).toEqual(['Druck', 'Vorbereitung', 'Erledigt']);
    const [flyer, stand] = board.structure.rows;
    expect(flyer.cells[FIELD_IDS.TITLE]).toBe('Flyer; drucken');
    expect(flyer.cells[FIELD_IDS.DUE_DATE]).toBe('2026-12-05');
    expect(flyer.statusBeforeDone).toBe('status-table-1');
    expect(stand.statusBeforeDone).toBeUndefined();
    expect(parseAssignees(stand.cells[FIELD_IDS.ASSIGNEE]).map((a) => a.name)).toEqual([
      'Kim K.',
      'Sam S.',
    ]);
  });

  it('liest Excel-Dateien mit echten Datumszellen', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Name', 'Section/Column', 'Due Date', 'Tags'],
      ['Rede', 'Backlog', new Date(2026, 11, 24), 'Presse, Social'],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Tasks');
    const bytes = new Uint8Array(
      XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    );

    const table = await readTable(bytes);
    const board = tableToBoard(table, guessMapping(table.headers), 'Asana', 'user-1');
    const [rede] = board.structure.rows;
    expect(rede.cells[FIELD_IDS.DUE_DATE]).toBe('2026-12-24');
    expect(rede.cells[FIELD_IDS.LABELS]).toEqual(['label-table-1', 'label-table-2']);
  });

  it('nimmt unseren eigenen CSV-Export (UTF-16, Tab) wieder auf', async () => {
    const fields = DEFAULT_FIELDS;
    const status = (
      fields.find((f) => f.id === FIELD_IDS.STATUS)?.typeOptions.options as SelectOption[]
    )[1];
    const csv = boardToDeckCsv({
      fields,
      rows: [
        {
          id: 'r1',
          createdBy: 'u',
          createdAt: '2026-11-01T10:00:00.000Z',
          cells: {
            [FIELD_IDS.TITLE]: 'Grüne Woche',
            [FIELD_IDS.STATUS]: status.id,
            [FIELD_IDS.DESCRIPTION]: 'Zeile 1\nZeile 2',
            [FIELD_IDS.DUE_DATE]: '2026-12-03',
            [FIELD_IDS.LABELS]: [],
            [FIELD_IDS.ASSIGNEE]: JSON.stringify([{ id: '', name: 'Kim', avatarRobotId: 1 }]),
          },
        },
      ],
    });
    const table = await readTable(encodeUtf16le(csv));
    const board = tableToBoard(table, guessMapping(table.headers), 'Mein Board', 'u');
    expect(statusNames(board.structure.fields)).toEqual([status.name]);
    const [row] = board.structure.rows;
    expect(row.cells[FIELD_IDS.TITLE]).toBe('Grüne Woche');
    expect(row.cells[FIELD_IDS.DESCRIPTION]).toBe('Zeile 1\nZeile 2');
    expect(row.cells[FIELD_IDS.DUE_DATE]).toBe('2026-12-03');
  });
});

describe('tableToBoard', () => {
  const table = {
    headers: ['Titel', 'Status'],
    rows: [
      ['A', ''],
      ['', 'X'],
      ['B', 'Offen'],
    ],
  };

  it('sammelt leere Status unter „Ohne Spalte" und überspringt Zeilen ohne Titel', () => {
    const board = tableToBoard(table, guessMapping(table.headers), 'T', 'u');
    expect(statusNames(board.structure.fields)).toEqual(['Ohne Spalte', 'Offen']);
    expect(board.cardCount).toBe(2);
  });

  it('verlangt eine Titelspalte und mindestens eine Karte', () => {
    const mapping = { ...guessMapping(table.headers), title: null };
    expect(() => tableToBoard(table, mapping, 'T', 'u')).toThrow(BoardImportError);
    expect(() =>
      tableToBoard({ headers: ['Titel'], rows: [['']] }, guessMapping(['Titel']), 'T', 'u')
    ).toThrow(BoardImportError);
  });
});

describe('parseDueCell', () => {
  it.each([
    ['2026-12-03', '2026-12-03'],
    ['03.12.2026', '2026-12-03'],
    ['3.12.26 14:00', '2026-12-03'],
    ['12/3/2026', '2026-12-03'],
    ['24/12/2026', '2026-12-24'],
    ['31.02.2026', null],
    ['bald', null],
    ['', null],
  ])('%s → %s', (input, expected) => {
    expect(parseDueCell(input)).toBe(expected);
  });
});

describe('looksLikeTaskList', () => {
  it.each([
    [['Aufgabenname', 'Bucketname', 'Fälligkeitsdatum'], true],
    [['Card Name', 'List Name'], true],
    [['Name', 'Due Date', 'Assignee'], true],
    [['Posten', 'Betrag 2026', 'Betrag 2027'], false],
    [['Name', 'E-Mail', 'Telefon'], false],
    [['Titel', 'Fällig'], false],
  ])('%j → %s', (headers, expected) => {
    expect(looksLikeTaskList(headers)).toBe(expected);
  });
});

describe('readTable — kaputte Dateien', () => {
  it('lehnt Binärmüll mit .csv-Endung ab', async () => {
    const bytes = Uint8Array.from({ length: 400 }, (_, i) => (i * 37) % 256);
    await expect(readTable(bytes)).rejects.toThrow('keine Textdatei');
  });

  it('übersetzt SheetJS-Fehler bei kaputten Excel-Dateien', async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode('kein zip')]);
    await expect(readTable(bytes)).rejects.toThrow('konnte nicht gelesen werden');
  });

  it('meldet eine leere Datei', async () => {
    await expect(readTable(new Uint8Array())).rejects.toThrow('leer');
  });
});
