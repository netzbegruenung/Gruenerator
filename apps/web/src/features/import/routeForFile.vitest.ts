import { describe, expect, it } from 'vitest';

import { IMPORT_ACCEPT, routeForFile } from './routeForFile';

describe('routeForFile', () => {
  it.each([
    ['Antrag.PDF', { kind: 'document', presentation: false }],
    ['Rede.docx', { kind: 'document', presentation: false }],
    ['Folien.pptx', { kind: 'document', presentation: true }],
    ['notiz.md', { kind: 'document', presentation: false }],
    ['trello.json', { kind: 'boardJson' }],
    ['Haushalt.xlsx', { kind: 'table' }],
    ['liste.csv', { kind: 'table' }],
    ['export.tsv', { kind: 'table' }],
    ['tabelle.ods', { kind: 'table' }],
    ['foto.png', { kind: 'unsupported' }],
    ['ohne-endung', { kind: 'unsupported' }],
  ])('%s', (name, expected) => {
    expect(routeForFile(name)).toEqual(expected);
  });

  it('lässt in der Dateiauswahl genau die Endungen zu, die geroutet werden', () => {
    for (const ext of Object.values(IMPORT_ACCEPT).flat()) {
      expect(routeForFile(`datei${ext}`).kind).not.toBe('unsupported');
    }
  });
});
