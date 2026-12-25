import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';

import {
  existingSheetsOf,
  fileTableToStructure,
  MAX_FILE_ROWS,
  planReplaceFromFile,
  readTableFile,
  type FileTable,
} from './sheetFromFile.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const haushalt = readFileSync(
  resolve(
    import.meta.dirname,
    '../document-services/DocumentProcessingService/__fixtures__/haushalt.xlsx'
  )
);

describe('readTableFile', () => {
  it('reads every visible sheet cell by cell, numbers as numbers', () => {
    const table = readTableFile(haushalt, 'haushalt.xlsx', XLSX_MIME);
    expect(table.sheets.map((s) => s.name)).toEqual(['Haushalt 2026', 'Mitglieder']);
    const [plan] = table.sheets;
    expect(plan.rows[0][0]).toBe('Haushaltsplan Kreisverband');
    expect(plan.rows[2].slice(0, 3)).toEqual(['Posten', 'Ansatz 2025', 'Ansatz 2026']);
    expect(plan.rows[3][1]).toBe(1250000);
    // Zeile 2 ist in der Datei leer — sie muss eine Zeile aus Leerzellen sein,
    // kein Loch, sonst verwirft Univer das ganze set_range_values.
    expect(plan.rows[1]).toEqual(Array(plan.rows[0].length).fill(null));
    for (const row of plan.rows) expect(row).toHaveLength(plan.rows[0].length);
    expect(table.truncated).toBe(false);
  });

  it('keeps formulas as formulas', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([['a'], [1], [2]]);
    ws['A4'] = { t: 'n', f: 'SUM(A2:A3)', v: 3 };
    ws['!ref'] = 'A1:A4';
    XLSX.utils.book_append_sheet(wb, ws, 'S');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    expect(readTableFile(buf, 'f.xlsx', XLSX_MIME).sheets[0].rows[3]).toEqual(['=SUM(A2:A3)']);
  });

  it('reads CSV raw, so a ZIP code keeps its leading zero', () => {
    const table = readTableFile(Buffer.from('Ort;PLZ\nDresden;01067\n'), 'orte.csv', 'text/csv');
    expect(table.sheets[0].rows).toEqual([
      ['Ort', 'PLZ'],
      ['Dresden', '01067'],
    ]);
  });

  it('cuts at the row limit and says so', () => {
    const csv = Array.from({ length: MAX_FILE_ROWS + 10 }, (_, i) => `${i}`).join('\n');
    const table = readTableFile(Buffer.from(csv), 'lang.csv', 'text/csv');
    expect(table.sheets[0].rows).toHaveLength(MAX_FILE_ROWS);
    expect(table.truncated).toBe(true);
  });
});

const small: FileTable = {
  truncated: false,
  sheets: [
    {
      name: 'Daten',
      rows: [
        ['Name', 'Wert'],
        ['a', 1],
      ],
    },
    { name: 'Extra', rows: [['x']] },
  ],
};

describe('fileTableToStructure', () => {
  it('keeps row 1 as row 1', () => {
    const s = fileTableToStructure(small, 'Titel');
    expect(s.title).toBe('Titel');
    expect(s.sheets[0]).toEqual({ name: 'Daten', columns: ['Name', 'Wert'], rows: [['a', 1]] });
  });
});

describe('planReplaceFromFile', () => {
  it('clears and reuses the existing sheets, adds the rest', () => {
    const plan = planReplaceFromFile(small, [
      { name: 'Tabelle1', rowCount: 100, columnCount: 26, usedRange: 'A1:C5' },
    ]);
    expect(plan.operations).toEqual([
      { type: 'clear_range', range: 'A1:C5', sheet: 'Tabelle1' },
      { type: 'rename_sheet', sheet: 'Tabelle1', name: 'Daten' },
      {
        type: 'set_range_values',
        range: 'A1:B2',
        values: [
          ['Name', 'Wert'],
          ['a', 1],
        ],
        sheet: 'Daten',
      },
      { type: 'add_sheet', name: 'Extra' },
      { type: 'set_range_values', range: 'A1:A1', values: [['x']], sheet: 'Extra' },
    ]);
    expect(plan.untouched).toEqual([]);
  });

  it('matches sheets by name first and leaves unmatched ones standing', () => {
    const plan = planReplaceFromFile(small, [
      { name: 'Notizen', rowCount: 100, columnCount: 26, usedRange: 'A1:A2' },
      { name: 'Daten', rowCount: 100, columnCount: 26, usedRange: null },
    ]);
    expect(plan.operations[0]).toEqual({
      type: 'set_range_values',
      range: 'A1:B2',
      values: small.sheets[0].rows,
      sheet: 'Daten',
    });
    // „Extra" takes the free sheet „Notizen".
    expect(plan.operations).toContainEqual({
      type: 'clear_range',
      range: 'A1:A2',
      sheet: 'Notizen',
    });
    expect(plan.untouched).toEqual([]);
  });

  it('grows the sheet before writing past its edge and writes in slices', () => {
    const rows = Array.from({ length: 450 }, (_, i) => [i]);
    const plan = planReplaceFromFile({ truncated: false, sheets: [{ name: 'S', rows }] }, [
      { name: 'S', rowCount: 300, columnCount: 26, usedRange: null },
    ]);
    expect(plan.operations[0]).toEqual({ type: 'insert_rows', at: 300, count: 150, sheet: 'S' });
    const writes = plan.operations.filter((o) => o.type === 'set_range_values');
    expect(writes.map((o) => (o.type === 'set_range_values' ? o.range : ''))).toEqual([
      'A1:A200',
      'A201:A400',
      'A401:A450',
    ]);
  });
});

describe('planReplaceFromFile — Text, der wie eine Zahl aussieht', () => {
  it('writes a ZIP code with a leading zero again as text', () => {
    const plan = planReplaceFromFile(
      {
        truncated: false,
        sheets: [
          {
            name: 'S',
            rows: [
              ['PLZ', 'Ort'],
              ['01067', 'Dresden'],
            ],
          },
        ],
      },
      []
    );
    expect(plan.operations.at(-1)).toEqual({
      type: 'set_range_values',
      range: 'A2:A2',
      values: [['01067']],
      asText: true,
      sheet: 'S',
    });
    expect(plan.operations.filter((o) => o.type === 'set_range_values' && o.asText)).toHaveLength(
      1
    );
  });
});

describe('existingSheetsOf', () => {
  it('derives the used range from the cells', () => {
    const sheets = existingSheetsOf({
      id: 's',
      title: 'T',
      workbook: {
        sheetOrder: ['a', 'b'],
        sheets: {
          a: {
            name: 'Eins',
            rowCount: 50,
            cellData: { 0: { 0: { v: 1 } }, 4: { 2: { f: '=1' } } },
          },
          b: { name: 'Zwei', cellData: {} },
        },
      },
    });
    expect(sheets).toEqual([
      { name: 'Eins', rowCount: 50, columnCount: 26, usedRange: 'A1:C5' },
      { name: 'Zwei', rowCount: 1000, columnCount: 26, usedRange: null },
    ]);
  });
});
