/**
 * Tests for the `/suche` query planning step.
 */

import { describe, it, expect, vi } from 'vitest';

import { planQuery } from './planQuery.js';

import type { SucheState } from '../types.js';

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

// Mock the external services
vi.mock('../../../search/QueryExpansionService.js', () => ({
  expandQuery: vi.fn().mockResolvedValue({
    primary: 'test query',
    alternatives: ['alternative query 1', 'alternative query 2'],
  }),
}));

vi.mock('../../../search/TemporalAnalyzer.js', () => ({
  analyzeTemporality: vi.fn().mockReturnValue({
    urgency: 'none',
    expressions: [],
    timeRange: undefined,
  }),
}));

function makeState(overrides: Partial<SucheState> = {}): SucheState {
  return {
    messages: [{ role: 'user', content: 'Verkehrswende in Kommunen' }],
    threadId: null,
    searchMode: 'web',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    userLocale: 'de-DE',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    agentConfig: {} as any,
    searchQuery: null,
    subQueries: null,
    hasTemporal: false,
    complexity: 'simple',
    queryType: 'general',
    intent: 'search',
    searchSources: ['documents', 'web'],
    notebookCollectionIds: [],
    defaultNotebookCollectionIds: [],
    detectedFilters: null,
    enabledTools: { search: true, web: true, examples: true, research: true },
    searchResults: [],
    citations: [],
    searchCount: 0,
    maxSearches: 2,
    qualityScore: 0,
    qualityAssessmentTimeMs: 0,
    responseText: '',
    followUpSuggestions: [],
    startTime: Date.now(),
    queryOptimizeTimeMs: 0,
    searchTimeMs: 0,
    rerankTimeMs: 0,
    searchedCollections: [],
    responseTimeMs: 0,
    error: null,
    ...overrides,
  };
}

describe('queryPlannerNode', () => {
  it('extracts search topic from raw query', async () => {
    const state = makeState({
      messages: [{ role: 'user', content: 'Suche nach Verkehrswende in Kommunen' }],
    });

    const result = await planQuery(state);

    expect(result.searchQuery).toBe('Verkehrswende in Kommunen');
  });

  it('generates subqueries via query expansion in web mode', async () => {
    const state = makeState();
    const result = await planQuery(state);

    expect(result.subQueries).toBeTruthy();
    expect(result.subQueries!.length).toBeGreaterThanOrEqual(2);
  });

  it('classifies person queries', async () => {
    const state = makeState({
      messages: [{ role: 'user', content: 'Wer ist Moritz Wächter?' }],
    });

    const result = await planQuery(state);

    expect(result.queryType).toBe('person');
  });

  it('classifies news queries and detects temporal', async () => {
    const { analyzeTemporality } = await import('../../../search/TemporalAnalyzer.js');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-call
    (analyzeTemporality as any).mockReturnValueOnce({
      urgency: 'current',
      expressions: ['aktuell'],
      timeRange: 'month',
    });

    const state = makeState({
      messages: [{ role: 'user', content: 'aktuelle Entwicklungen Energiewende' }],
    });

    const result = await planQuery(state);

    expect(result.queryType).toBe('news');
    expect(result.hasTemporal).toBe(true);
  });

  it('classifies comparative queries', async () => {
    const state = makeState({
      messages: [{ role: 'user', content: 'Vergleich Verkehrspolitik Deutschland Österreich' }],
    });

    const result = await planQuery(state);

    expect(result.queryType).toBe('comparative');
  });

  it('plans no sub-queries in deep mode — the deep search widens by itself', async () => {
    const state = makeState({ searchMode: 'deep' });
    const result = await planQuery(state);

    expect(result.subQueries).toBeNull();
    expect(result.complexity).toBe('complex');
  });

  it('sets queryOptimizeTimeMs', async () => {
    const state = makeState();
    const result = await planQuery(state);

    expect(result.queryOptimizeTimeMs).toBeGreaterThanOrEqual(0);
  });
});
