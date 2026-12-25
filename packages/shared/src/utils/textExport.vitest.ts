import { describe, expect, it } from 'vitest';

import { markdownTables, markdownToPlainText, toCsv } from './textExport';

describe('markdownToPlainText', () => {
  it('keeps the structure a reader needs and drops the markup', () => {
    const md = [
      '## Termine im Dezember',
      '',
      'Wir treffen uns **zweimal**, mehr auf [gruene.de](https://gruene.de).',
      '',
      '- Kreisvorstand',
      '  - mit *Gästen*',
      '1. Weihnachtsfeier',
      '> Zitat',
      '---',
      'Quelle: [Bericht](quelle:2)',
    ].join('\n');
    expect(markdownToPlainText(md)).toBe(
      [
        'Termine im Dezember',
        '',
        'Wir treffen uns zweimal, mehr auf gruene.de (https://gruene.de).',
        '',
        '• Kreisvorstand',
        '  • mit Gästen',
        '1. Weihnachtsfeier',
        'Zitat',
        '',
        'Quelle: Bericht',
        '',
      ].join('\n')
    );
  });

  it('turns tables into tab-separated rows and leaves code blocks as they are', () => {
    const md = [
      '| Ort | Zeit |',
      '|---|:--:|',
      '| **Büro** | 18:00 |',
      '',
      '```',
      'a * b',
      '```',
    ].join('\n');
    expect(markdownToPlainText(md)).toBe('Ort\tZeit\nBüro\t18:00\n\na * b\n');
  });
});

describe('markdownTables', () => {
  it('reads every table with a separator row, header first', () => {
    const md = [
      'Text davor',
      '| Datum | Titel |',
      '| --- | --- |',
      '| 15.12. | Vorstand \\| KV |',
      '',
      '| kein | Separator |',
      '| a | b |',
      '',
      '| x |',
      '|:-:|',
      '| 1 |',
    ].join('\n');
    expect(markdownTables(md)).toEqual([
      [
        ['Datum', 'Titel'],
        ['15.12.', 'Vorstand | KV'],
      ],
      [['x'], ['1']],
    ]);
  });

  it('ignores pipe lines inside code blocks', () => {
    expect(markdownTables('```\n| a |\n|---|\n```')).toEqual([]);
  });
});

describe('toCsv', () => {
  it('writes semicolon CSV with BOM and quotes what needs quoting', () => {
    expect(
      toCsv([
        ['Titel', 'Betrag'],
        ['Feier; mit "Glühwein"', '12,50'],
        ['zwei\nZeilen', ' Rand '],
      ])
    ).toBe('\uFEFFTitel;Betrag\r\n"Feier; mit ""Glühwein""";12,50\r\n"zwei\nZeilen";" Rand "\r\n');
  });
});
