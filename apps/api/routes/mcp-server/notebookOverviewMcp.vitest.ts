import { describe, expect, it } from 'vitest';

import { ownOverviewText } from './notebookOverviewMcp.js';

import type { NotebookDoc } from '../../services/notebook/notebookFacets.js';
import type { NotebookSourceRow } from '../../services/notebook/notebookSources.js';

const doc = (id: string, over: Partial<NotebookSourceRow>): NotebookDoc => ({
  priority: null,
  row: {
    id,
    title: `Titel ${id}`,
    sourceType: 'manual',
    documentType: 'upload',
    sourceUrl: null,
    pages: null,
    sizeBytes: null,
    words: null,
    wordsEstimated: false,
    chars: null,
    status: 'completed',
    createdAt: '2026-01-01T00:00:00.000Z',
    docDate: null,
    docDateKind: null,
    gremium: null,
    tags: [],
    ...over,
  },
});

describe('ownOverviewText', () => {
  it('nennt Umfang, Filterwerte und die neuesten Quellen mit sourceId', () => {
    const out = ownOverviewText('Kreistag', 'nb-1', [
      doc('a', { gremium: 'Kreistag', docDate: '2024-03-18' }),
      doc('b', { gremium: 'Kreistag', docDate: '2025-06-01' }),
    ]);
    expect(out).toContain('2 Quellen');
    expect(out).toContain('Gremium (filters.gremium): Kreistag (2)');
    expect(out).toContain('Zeitraum (date_from/date_to): 2024-03-18 bis 2025-06-01');
    // Neueste zuerst.
    expect(out.indexOf('Titel b')).toBeLessThan(out.indexOf('Titel a'));
    expect(out).toContain('sourceId b');
    expect(out).toContain('notebookIds ["nb-1"]');
  });

  it('sagt ehrlich, wenn ein Notebook leer ist', () => {
    expect(ownOverviewText('Leer', 'nb-2', [])).toContain('keine Quellen');
  });
});
