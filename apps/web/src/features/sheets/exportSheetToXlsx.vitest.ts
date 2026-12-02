import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import { buildSheetFile, buildXlsxWorkbook, toXlsxFilename } from './exportSheetToXlsx';

import type { IWorkbookData } from '@gruenerator/sheets';

// Minimal snapshot: values of each JS type + a formula cell across two sheets,
// with sheet names that need sanitising and dedup.
const snapshot = {
  id: 'doc-1',
  sheetOrder: ['s1', 's2'],
  sheets: {
    s1: {
      id: 's1',
      name: 'Umsatz/2024',
      cellData: {
        0: { 0: { v: 'Name' }, 1: { v: 'Betrag' } },
        1: { 0: { v: 'Ada' }, 1: { v: 42 } },
        2: { 0: { v: 'Grace' }, 1: { v: 8 } },
        3: { 1: { f: '=SUM(B2:B3)' } },
      },
    },
    s2: {
      id: 's2',
      name: 'Umsatz/2024',
      cellData: { 0: { 0: { v: true } } },
    },
  },
} as unknown as IWorkbookData;

describe('buildXlsxWorkbook', () => {
  it('carries values and preserves formulas (without the leading =)', () => {
    const book = buildXlsxWorkbook(XLSX, snapshot);
    const ws = book.Sheets[book.SheetNames[0]];

    expect((ws['A2'] as XLSX.CellObject).v).toBe('Ada');
    expect((ws['B2'] as XLSX.CellObject).t).toBe('n');
    expect((ws['B2'] as XLSX.CellObject).v).toBe(42);
    expect((ws['B4'] as XLSX.CellObject).f).toBe('SUM(B2:B3)');
  });

  it('keeps boolean cell type', () => {
    const book = buildXlsxWorkbook(XLSX, snapshot);
    const ws = book.Sheets[book.SheetNames[1]];
    expect((ws['A1'] as XLSX.CellObject).t).toBe('b');
    expect((ws['A1'] as XLSX.CellObject).v).toBe(true);
  });

  it('sanitises and de-duplicates sheet names (Excel limits)', () => {
    const book = buildXlsxWorkbook(XLSX, snapshot);
    // "/" is illegal in a sheet name → replaced; the duplicate gets a suffix.
    expect(book.SheetNames[0]).toBe('Umsatz 2024');
    expect(book.SheetNames[1]).not.toBe(book.SheetNames[0]);
    expect(book.SheetNames.every((n) => n.length <= 31)).toBe(true);
  });

  it('round-trips through a real xlsx write/read', () => {
    const book = buildXlsxWorkbook(XLSX, snapshot);
    const buf = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    const reread = XLSX.read(buf, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      reread.Sheets[reread.SheetNames[0]]
    );
    expect(rows[0]).toMatchObject({ Name: 'Ada', Betrag: 42 });
  });

  it('writes a real zip container, not a stub', () => {
    // The export swapped writeFileXLSX (which clicks its own anchor inside
    // SheetJS) for write + Blob. A .xlsx IS a zip, so the local file header
    // magic is the cheapest proof the bytes are still a workbook.
    const book = buildXlsxWorkbook(XLSX, snapshot);
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
  });

  it('never yields a zero-sheet book', () => {
    const empty = { id: 'x', sheetOrder: [], sheets: {} } as unknown as IWorkbookData;
    const book = buildXlsxWorkbook(XLSX, empty);
    expect(book.SheetNames.length).toBe(1);
  });
});

describe('buildSheetFile', () => {
  it('writes an .ods that SheetJS reads back', async () => {
    const blob = buildSheetFile(XLSX, snapshot, 'ods');
    expect(blob.type).toBe('application/vnd.oasis.opendocument.spreadsheet');
    const reread = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: 'array' });
    expect(reread.SheetNames).toHaveLength(2);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      reread.Sheets[reread.SheetNames[0]]
    );
    expect(rows[0]).toMatchObject({ Name: 'Ada', Betrag: 42 });
  });

  /** Bytes, not Blob.text(): the UTF-8 decoder swallows the BOM under test. */
  const csvOf = async (sheetId: string) => {
    const bytes = new Uint8Array(
      await buildSheetFile(XLSX, snapshot, 'csv', sheetId).arrayBuffer()
    );
    return { bom: [...bytes.slice(0, 3)], text: new TextDecoder().decode(bytes.slice(3)) };
  };

  it('writes the active sheet only as semicolon CSV with a BOM', async () => {
    const csv = await csvOf('s1');
    // The BOM is what makes German Excel read UTF-8.
    expect(csv.bom).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.text.split('\r\n').slice(0, 3)).toEqual(['Name;Betrag', 'Ada;42', 'Grace;8']);
    expect((await csvOf('s2')).text.trim()).toBe('TRUE');
  });

  it('falls back to the first sheet for an unknown active sheet', async () => {
    expect((await csvOf('gone')).text.startsWith('Name;Betrag')).toBe(true);
  });
});

describe('toXlsxFilename', () => {
  it('uses the requested extension', () => {
    expect(toXlsxFilename('Termine.xlsx', 'csv')).toBe('Termine.csv');
    expect(toXlsxFilename('Termine', 'ods')).toBe('Termine.ods');
  });
  it('strips an existing spreadsheet extension and illegal chars, appends .xlsx', () => {
    expect(toXlsxFilename('Mitglieder: Q1/Q2.csv')).toBe('Mitglieder Q1Q2.xlsx');
  });
  it('keeps a dot that is part of the title, not an extension', () => {
    expect(toXlsxFilename('Budget v1.2')).toBe('Budget v1.2.xlsx');
    expect(toXlsxFilename('Kennzahlen Q1.2 final')).toBe('Kennzahlen Q1.2 final.xlsx');
  });
  it('falls back for an empty title', () => {
    expect(toXlsxFilename('   ')).toBe('Tabelle.xlsx');
  });
});
