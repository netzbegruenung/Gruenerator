import { describe, expect, it } from 'vitest';

import { filterNotebookDocs, notebookFacets, type NotebookDoc } from './notebookFacets.js';

import type { NotebookSourceRow } from './notebookSources.js';

function doc(
  id: string,
  over: Partial<NotebookSourceRow> = {},
  priority: NotebookDoc['priority'] = null
): NotebookDoc {
  return {
    priority,
    row: {
      id,
      title: id,
      sourceType: 'manual',
      documentType: 'upload',
      sourceUrl: null,
      pages: null,
      sizeBytes: null,
      words: null,
      wordsEstimated: false,
      chars: null,
      status: 'completed',
      createdAt: '2026-01-10T00:00:00.000Z',
      docDate: null,
      docDateKind: null,
      gremium: null,
      tags: [],
      ...over,
    },
  };
}

const docs = [
  doc('a', { gremium: 'Kreistag', docDate: '2024-03-18', tags: ['haushalt'] }, 'high'),
  doc('b', { gremium: 'Kreistag', tags: ['haushalt', 'radverkehr'] }),
  doc('c', { sourceType: 'wolke', docDate: '2025-06-01' }),
];

describe('notebookFacets', () => {
  it('zählt Quellen je Wert und nennt den Zeitraum', () => {
    const fields = notebookFacets(docs);
    const by = Object.fromEntries(fields.map((f) => [f.field, f]));
    expect(by.gremium!.values).toEqual([{ value: 'Kreistag', count: 2 }]);
    expect(by.tag!.values).toEqual([
      { value: 'haushalt', count: 2 },
      { value: 'radverkehr', count: 1 },
    ]);
    expect(by.priority!.values).toEqual([
      { value: 'normal', count: 2 },
      { value: 'high', count: 1 },
    ]);
    // b hat kein Dokumentdatum — dann zählt der Upload.
    expect(by.date).toMatchObject({ min: '2024-03-18', max: '2026-01-10' });
  });

  it('lässt eine Priorität weg, die alle teilen', () => {
    const fields = notebookFacets([doc('x'), doc('y')]);
    expect(fields.find((f) => f.field === 'priority')).toBeUndefined();
  });
});

describe('filterNotebookDocs', () => {
  const ids = (out: NotebookDoc[]) => out.map((d) => d.row.id);

  it('verknüpft Felder mit „und", Werte eines Feldes mit „oder"', () => {
    expect(ids(filterNotebookDocs(docs, { gremium: 'kreistag', tag: 'radverkehr' }))).toEqual([
      'b',
    ]);
    expect(ids(filterNotebookDocs(docs, { source_type: ['wolke', 'manual'] }))).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(ids(filterNotebookDocs(docs, { priority: 'high' }))).toEqual(['a']);
  });

  it('grenzt über das Dokumentdatum ein', () => {
    expect(
      ids(filterNotebookDocs(docs, { date_from: '2025-01-01', date_to: '2025-12-31' }))
    ).toEqual(['c']);
  });

  it('wirft bei einem Feld, das Notebooks nicht kennen', () => {
    expect(() => filterNotebookDocs(docs, { themes: 'klima' })).toThrow(/themes/);
  });
});
