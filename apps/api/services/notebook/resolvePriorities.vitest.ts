import { describe, expect, it, vi } from 'vitest';

import { loadPriorityLookup, withPriorities } from './resolvePriorities.js';

import type { ExpandedChunkResult } from '../search/types.js';

const hit = (
  document_id: string,
  collection_id: string,
  content_type: string | null = null
): ExpandedChunkResult => ({
  document_id,
  collection_id,
  content_type,
  source_url: null,
  title: document_id,
  snippet: '',
  filename: null,
  similarity: 0.8,
  chunk_index: 0,
  page_number: null,
});

const deps = (over: Partial<Parameters<typeof loadPriorityLookup>[1]> = {}) => ({
  userLinks: vi.fn(async () => [
    { document_id: 'wahlprogramm', priority: 'high' as const },
    { document_id: 'notiz', priority: null },
  ]),
  lvMap: vi.fn(async () => new Map([['presse', 'low' as const]])),
  lvIdFor: (id: string) => (id === 'berlin-system' ? 'berlin' : null),
  ...over,
});

describe('notebook source priorities', () => {
  it('own notebook hit gets its link priority', async () => {
    const lookup = await loadPriorityLookup([{ id: 'n1', isSystem: false }], deps());
    const out = withPriorities([hit('wahlprogramm', 'n1'), hit('notiz', 'n1')], lookup);
    expect(out.map((r) => r.priority ?? null)).toEqual(['high', null]);
  });

  it('lv hit gets category priority by content_type', async () => {
    const lookup = await loadPriorityLookup([{ id: 'berlin-system', isSystem: true }], deps());
    const out = withPriorities([hit('pm-1', 'berlin-system', 'presse')], lookup);
    expect(out[0].priority).toBe('low');
  });

  it('lv hit without content_type stays normal', async () => {
    const lookup = await loadPriorityLookup([{ id: 'berlin-system', isSystem: true }], deps());
    const out = withPriorities([hit('x', 'berlin-system', null)], lookup);
    expect(out[0].priority ?? null).toBeNull();
  });

  it('multi search resolves each hit by its own collection', async () => {
    const lookup = await loadPriorityLookup(
      [
        { id: 'n1', isSystem: false },
        { id: 'berlin-system', isSystem: true },
      ],
      deps()
    );
    const out = withPriorities(
      [hit('wahlprogramm', 'n1'), hit('wahlprogramm', 'berlin-system', 'presse')],
      lookup
    );
    expect(out.map((r) => r.priority)).toEqual(['high', 'low']);
  });

  it('a non-LV system collection is never looked up', async () => {
    const d = deps();
    await loadPriorityLookup([{ id: 'bundestag-system', isSystem: true }], d);
    expect(d.lvMap).not.toHaveBeenCalled();
    expect(d.userLinks).not.toHaveBeenCalled();
  });

  it('lookup failure leaves results unprioritized', async () => {
    const lookup = await loadPriorityLookup(
      [{ id: 'n1', isSystem: false }],
      deps({ userLinks: vi.fn(async () => Promise.reject(new Error('qdrant down'))) })
    );
    const out = withPriorities([hit('wahlprogramm', 'n1')], lookup);
    expect(out[0].priority ?? null).toBeNull();
  });
});
