import { describe, expect, it } from 'vitest';

import {
  attachmentWindowIds,
  extractPdfTables,
  isPdfTableCsvName,
  isPdfWithTableCsv,
  pdfTableFileName,
  tableToCsv,
  withoutTableRows,
} from './pdfTableCsv.js';

// The shape Mistral OCR returned live for a survey export (01.12.2026):
// header with padded cells, `| --- |` separator, `## Seite N` between pages.
const HEAD = '|  ID | Ortsteil | Zustimmung | Kommentar  |\n| --- | --- | --- | --- |';
const page = (n: number, rows: string[], head = HEAD) =>
  `## Seite ${n}\n\n${head}\n${rows.join('\n')}`;

describe('extractPdfTables', () => {
  it('merges a table that runs over pages with a repeated header', () => {
    const text = [
      '## Seite 1\n\n# Umfrage\n\nExport aller Einzelantworten.\n\n' +
        `${HEAD}\n|  1 | Hafen | ja | Mehr Bänke  |\n|  2 | Westend | nein |  |`,
      page(2, ['|  3 | Altstadt | ja | x |', '|  4 | Hafen | nein | y |']),
    ].join('\n\n');

    const tables = extractPdfTables(text);
    expect(tables).toHaveLength(1);
    expect(tables[0].header).toEqual(['ID', 'Ortsteil', 'Zustimmung', 'Kommentar']);
    expect(tables[0].rows.map((r) => r[0])).toEqual(['1', '2', '3', '4']);
  });

  it('keeps the first row of a continuation without a repeated header as data', () => {
    const text = [
      page(1, ['| 1 | Hafen | ja | a |', '| 2 | Westend | nein | b |']),
      // OCR reads the first data row of page 2 as its header.
      `## Seite 2\n\n| 3 | Altstadt | ja | c |\n| --- | --- | --- | --- |\n| 4 | Hafen | nein | d |`,
    ].join('\n\n');

    expect(extractPdfTables(text)[0].rows.map((r) => r[0])).toEqual(['1', '2', '3', '4']);
  });

  it('glues a row the page break split back together', () => {
    const text = [
      page(1, ['|  21 | Südstadt | nein |   |', '|  22 | Altstadt | ja | Radwege sind zu  |']),
      page(2, ['|   |  |  | schmal  |', '|  23 | Südstadt | nein | Schöner Marktplatz  |']),
    ].join('\n\n');

    const rows = extractPdfTables(text)[0].rows;
    expect(rows.map((r) => r[0])).toEqual(['21', '22', '23']);
    expect(rows[1][3]).toBe('Radwege sind zu schmal');
  });

  it('does not merge two tables separated by prose', () => {
    const rows = ['| 1 | a | b | c |', '| 2 | a | b | c |', '| 3 | a | b | c |'];
    const text = `${HEAD}\n${rows.join('\n')}\n\nZwischentext.\n\n${HEAD}\n${rows.join('\n')}`;
    expect(extractPdfTables(text)).toHaveLength(2);
  });

  it('ignores layout tables with fewer than three data rows', () => {
    expect(extractPdfTables(`${HEAD}\n| 1 | a | b | c |`)).toEqual([]);
    expect(extractPdfTables('Nur Fliesstext, keine Tabelle.')).toEqual([]);
  });

  it('reads escaped pipes inside a cell as text', () => {
    const t = extractPdfTables(
      `| A | B |\n| --- | --- |\n| x \\| y | 1 |\n| z | 2 |\n| w | 3 |`
    )[0];
    expect(t.rows[0]).toEqual(['x | y', '1']);
  });

  it('joins a date the cell wrapped at its hyphen', () => {
    const t = extractPdfTables(
      `| A | B |\n| --- | --- |\n| 2026- 10-02 | 1 |\n| z | 2 |\n| w | 3 |`
    )[0];
    expect(t.rows[0][0]).toBe('2026-10-02');
  });
});

describe('pdfTableFileName / isPdfWithTableCsv', () => {
  it('recognises the PDF behind its derived CSVs, and nothing else', () => {
    const one = pdfTableFileName('Umfrage.pdf', 0, 1);
    const two = pdfTableFileName('Bericht.PDF', 1, 2);
    expect([one, two]).toEqual(['Umfrage (Tabelle).csv', 'Bericht (Tabelle 2).csv']);
    expect(isPdfWithTableCsv('Umfrage.pdf', [one])).toBe(true);
    expect(isPdfWithTableCsv('Bericht.PDF', [two])).toBe(true);
    expect(isPdfWithTableCsv('Umfrage-alt.pdf', [one])).toBe(false);
    expect(isPdfWithTableCsv('Beschluss.pdf', [one])).toBe(false);
    expect(isPdfWithTableCsv('Umfrage (Tabelle).csv', [one])).toBe(false);
  });
});

describe('tableToCsv', () => {
  it('quotes commas, quotes and newlines and pads short rows', () => {
    const csv = tableToCsv({
      header: ['Name', 'Kommentar', 'Note'],
      rows: [
        ['A', 'gut, aber "laut"', '2'],
        ['B', 'kurz'],
      ],
    });
    expect(csv).toBe('Name,Kommentar,Note\nA,"gut, aber ""laut""",2\nB,kurz,\n');
  });
});

describe('isPdfTableCsvName', () => {
  it('knows the names pdfTableFileName gives and nothing else', () => {
    expect(isPdfTableCsvName(pdfTableFileName('DB_Ticket.pdf', 0, 1))).toBe(true);
    expect(isPdfTableCsvName(pdfTableFileName('DB_Ticket.pdf', 1, 2))).toBe(true);
    expect(isPdfTableCsvName('Haushalt 2026.csv')).toBe(false);
    expect(isPdfTableCsvName('Tabelle.csv')).toBe(false);
  });
});

describe('attachmentWindowIds (#6599)', () => {
  // The upload from the issue, newest first: four PDFs, five derived CSVs.
  const rows = [
    'DB_Rechnung_297200964435 (Tabelle).csv',
    'DB_Rechnung_297200964435.pdf',
    'DB_Ticket_297200964435 (Tabelle).csv',
    'DB_Ticket_297200964435.pdf',
    'DB_Rechnung_469700779983 (Tabelle).csv',
    'DB_Rechnung_469700779983.pdf',
    'DB_Ticket_469700779983 (Tabelle 2).csv',
    'DB_Ticket_469700779983 (Tabelle 1).csv',
    'DB_Ticket_469700779983.pdf',
  ].map((name) => ({ id: name, name }));

  it('keeps every uploaded PDF and lets its table CSVs ride along', () => {
    expect(attachmentWindowIds(rows, 5)).toEqual(new Set(rows.map((r) => r.id)));
  });

  it('counts only uploads against the limit, and drops a CSV with its PDF', () => {
    const ids = attachmentWindowIds(rows, 2);
    expect([...ids].sort()).toEqual(
      [
        'DB_Rechnung_297200964435.pdf',
        'DB_Rechnung_297200964435 (Tabelle).csv',
        'DB_Ticket_297200964435.pdf',
        'DB_Ticket_297200964435 (Tabelle).csv',
      ].sort()
    );
  });

  it('counts a CSV the person uploaded like any other file', () => {
    const own = [
      { id: 'c', name: 'Haushalt (Tabelle).csv' },
      { id: 'p', name: 'Bericht.pdf' },
    ];
    expect(attachmentWindowIds(own, 1)).toEqual(new Set(['c']));
  });
});

describe('withoutTableRows', () => {
  it('lässt den Fließtext stehen und nimmt nur die Tabellenzeilen heraus', () => {
    const text = 'Vorher.\n\n| Art | Frist |\n| --- | --- |\n| Logs | 7 Tage |\n\nNachher.';
    expect(withoutTableRows(text)).toBe('Vorher.\n\nNachher.');
  });

  it('wird leer, wenn nur eine Tabelle da war', () => {
    expect(withoutTableRows('| 412 | Nordviertel |')).toBe('');
  });
});
