import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, it, vi } from 'vitest';

import { describeWorkbookSheets, extractXlsxSheets } from './xlsxSheetNames.js';

vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

function syntheticWorkbook(sheetTags: string): Buffer {
  const zip = new AdmZip();
  zip.addFile(
    'xl/workbook.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><workbook><sheets>${sheetTags}</sheets></workbook>`
    )
  );
  return zip.toBuffer();
}

// Real user workbook checked in as the Pyodide fixture (4 sheets).
const FIXTURE = path.resolve(
  __dirname,
  '../../../../../packages/chat/src/pyodide/fixtures/excel_test_tabelle.xlsx'
);

describe('extractXlsxSheets', () => {
  it.skipIf(!existsSync(FIXTURE))('reads the sheet map of a real workbook in order', () => {
    expect(extractXlsxSheets(readFileSync(FIXTURE))?.map((s) => s.name)).toEqual([
      'Mitarbeiter',
      'Zeiterfassung',
      'Aufgaben',
      'Lösungen',
    ]);
  });

  it('unescapes XML entities in sheet names', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="Umsatz &amp; Kosten" sheetId="1"/><sheet name="Q1&lt;2024&gt;" sheetId="2"/>'
    );
    expect(extractXlsxSheets(bytes)?.map((s) => s.name)).toEqual(['Umsatz & Kosten', 'Q1<2024>']);
  });

  it('returns null for non-zip bytes and zips without a workbook', () => {
    expect(extractXlsxSheets(Buffer.from('kein zip'))).toBeNull();
    const zip = new AdmZip();
    zip.addFile('irgendwas.txt', Buffer.from('x'));
    expect(extractXlsxSheets(zip.toBuffer())).toBeNull();
  });
});

describe('describeWorkbookSheets', () => {
  it('describes multi-sheet workbooks with the sheets[] convention', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="Daten" sheetId="1"/><sheet name="Archiv" sheetId="2"/>'
    );
    const note = describeWorkbookSheets(bytes);
    expect(note).toContain('Arbeitsmappe mit 2 Blättern: Daten, Archiv');
    expect(note).toContain("df das Blatt 'Daten'");
    expect(note).toContain("sheets['Blattname']");
  });

  it('stays silent for single-sheet workbooks and unreadable bytes', () => {
    expect(describeWorkbookSheets(syntheticWorkbook('<sheet name="Nur" sheetId="1"/>'))).toBeNull();
    expect(describeWorkbookSheets(Buffer.from('kaputt'))).toBeNull();
  });

  it('leaves hidden and veryHidden sheets out of the list, whatever the attribute order', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="A" sheetId="1" r:id="rId1"/>' +
        '<sheet state="hidden" name="Hilfsdaten" sheetId="2"/>' +
        '<sheet name="B" sheetId="3" state="visible"/>' +
        '<sheet sheetId="4" name="Tief" state="veryHidden" r:id="rId4"/>'
    );
    const note = describeWorkbookSheets(bytes);
    expect(note).toContain('Arbeitsmappe mit 2 Blättern: A, B.');
    expect(note).not.toContain('Hilfsdaten');
    expect(note).not.toContain('Tief');
    expect(note).toContain("df das Blatt 'A'");
  });

  it('stays silent when only one sheet is visible and df is that sheet', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="Nur" sheetId="1"/><sheet name="Hilfsdaten" sheetId="2" state="hidden"/>'
    );
    expect(describeWorkbookSheets(bytes)).toBeNull();
  });

  it('says so when df (the first sheet overall) is hidden', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="Roh" sheetId="1" state="hidden"/><sheet name="A" sheetId="2"/><sheet name="B" sheetId="3"/>'
    );
    const note = describeWorkbookSheets(bytes);
    expect(note).toContain('Arbeitsmappe mit 2 Blättern: A, B.');
    expect(note).toContain("df das ausgeblendete Blatt 'Roh'");
  });

  it('still annotates a single visible sheet when df is a hidden one', () => {
    const bytes = syntheticWorkbook(
      '<sheet name="Roh" sheetId="1" state="hidden"/><sheet name="A" sheetId="2"/>'
    );
    expect(describeWorkbookSheets(bytes)).toContain("df das ausgeblendete Blatt 'Roh'");
  });
});
