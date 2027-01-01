import { describe, it, expect } from 'vitest';

import {
  buildContextSummary,
  hasMarkedSources,
  PRIORITY_RULE,
  sourcePriorityPart,
} from './contextSummary.js';

import type { ReferencesMap } from './types.js';

const ref = (over: Partial<ReferencesMap[string]>): ReferencesMap[string] => ({
  title: 'Wahlprogramm',
  snippets: [['Windkraft massiv ausbauen']],
  description: null,
  date: null,
  source: 'grundsatz',
  document_id: 'doc-1',
  source_url: null,
  filename: null,
  similarity_score: 0.8,
  chunk_index: 0,
  page_number: null,
  ...over,
});

describe('buildContextSummary', () => {
  it('leads with today and tags each dated source', () => {
    const map: ReferencesMap = {
      '1': ref({ date: '2025-03-15', collection_name: 'Grundsatz' }),
      '2': ref({ title: 'Antrag', date: null }),
    };
    const out = buildContextSummary(map, new Date('2026-09-02T12:00:00Z'));
    expect(out.startsWith('Heutiges Datum: 2. September 2026\n\n')).toBe(true);
    expect(out).toContain(
      '1. [Grundsatz] (Datum: März 2025) Wahlprogramm — "Windkraft massiv ausbauen"'
    );
    expect(out).toContain('2. Antrag — "Windkraft massiv ausbauen"');
  });

  it('beschriftet eine reine Upload-Zeit als hochgeladen, nicht als Datum', () => {
    const map: ReferencesMap = {
      '1': ref({ title: 'Beschluss', date: null, uploaded_at: '2026-03-12T10:00:00Z' }),
    };
    const out = buildContextSummary(map, new Date('2026-09-02T12:00:00Z'));
    expect(out).toContain('1. (hochgeladen: März 2026) Beschluss');
    expect(out).not.toContain('Datum: März 2026');
  });

  it('zeigt das echte Datum, wenn es eines gibt', () => {
    const map: ReferencesMap = {
      '1': ref({ title: 'Beschluss', date: '2024-01-08', uploaded_at: '2026-03-12T10:00:00Z' }),
    };
    const out = buildContextSummary(map, new Date('2026-09-02T12:00:00Z'));
    expect(out).toContain('1. (Datum: Januar 2024) Beschluss');
    expect(out).not.toContain('hochgeladen');
  });
});

describe('source priority in the prompt', () => {
  it('buildContextSummary prefixes [maßgeblich] and [nachrangig]', () => {
    const map: ReferencesMap = {
      '1': ref({ priority: 'high' }),
      '2': ref({ title: 'PM', priority: 'low' }),
      '3': ref({ title: 'Notiz' }),
    };
    const out = buildContextSummary(map, new Date('2026-12-10T12:00:00Z'));
    expect(out).toContain('1. [maßgeblich] Wahlprogramm — ');
    expect(out).toContain('2. [nachrangig] PM — ');
    expect(out).toContain('3. Notiz — ');
  });

  it('sourcePriorityPart is empty for normal and missing', () => {
    expect(sourcePriorityPart({ priority: 'normal' })).toBe('');
    expect(sourcePriorityPart({})).toBe('');
  });

  it('no marked source → no rule, marked source → rule', () => {
    expect(hasMarkedSources([ref({}), ref({ priority: 'normal' })])).toBe(false);
    expect(hasMarkedSources([ref({}), ref({ priority: 'low' })])).toBe(true);
    expect(PRIORITY_RULE).toContain('[maßgeblich]');
  });
});
