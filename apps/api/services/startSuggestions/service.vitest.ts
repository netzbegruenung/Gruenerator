import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CachedSuggestion, SourceItem, SuggestionSources } from './types.js';

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  generate: vi.fn(),
  getCached: vi.fn(),
  setCached: vi.fn(),
  deleteCached: vi.fn(),
  redisSet: vi.fn(),
}));

vi.mock('./sources.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sources.js')>()),
  loadSuggestionSources: mocks.load,
}));
vi.mock('./generate.js', () => ({ generateSuggestions: mocks.generate }));
vi.mock('../../utils/redis/jsonCache.js', () => ({
  getCachedJson: mocks.getCached,
  setCachedJson: mocks.setCached,
  deleteCachedKey: mocks.deleteCached,
}));
vi.mock('../../utils/redis/client.js', () => ({
  default: { set: mocks.redisSet },
  redisClient: { set: mocks.redisSet },
}));

const { getStartSuggestions, warmStartSuggestions } = await import('./service.js');
const { forgetStartSuggestions } = await import('./cache.js');
const { sourceFingerprint } = await import('./sources.js');
const { starterSet } = await import('./fallback.js');

const item = (kind: SourceItem['kind'], id: string, ref: string): SourceItem => ({
  ref,
  kind,
  id,
  title: kind === 'memory' ? null : `Titel ${id}`,
  excerpt: 'Auszug',
  updatedAt: '2026-12-01T10:00:00.000Z',
});

const LIVE = [item('chat', 't1', 'c1'), item('chat', 't2', 'c2'), item('document', 'doc1', 'd1')];

const sources = (over: Partial<SuggestionSources> = {}): SuggestionSources => ({
  userId: 'u1',
  locale: 'de-DE',
  hasConsent: true,
  memoryEnabled: true,
  items: LIVE,
  ...over,
});

const suggestion = (
  text: string,
  kind: 'chat' | 'document' | 'memory',
  id: string
): CachedSuggestion => ({
  text,
  kind: 'text',
  sources: [{ kind, id }],
});

const FOUR = [
  suggestion('Eins', 'chat', 't1'),
  suggestion('Zwei', 'chat', 't2'),
  suggestion('Drei', 'document', 'doc1'),
  suggestion('Weg', 'chat', 't-gone'),
];

const cacheEntry = (
  s: SuggestionSources,
  items: CachedSuggestion[],
  ageMs = 0,
  fingerprint?: string
) => ({
  generatedAt: new Date(Date.now() - ageMs).toISOString(),
  fingerprint: fingerprint ?? sourceFingerprint(s),
  items,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redisSet.mockResolvedValue('OK');
  mocks.getCached.mockResolvedValue(null);
  mocks.generate.mockResolvedValue([
    suggestion('Eins', 'chat', 't1'),
    suggestion('Zwei', 'chat', 't2'),
    suggestion('Drei', 'document', 'doc1'),
  ]);
});

describe('getStartSuggestions', () => {
  it('without consent: drops the cache and answers with the starter set', async () => {
    mocks.load.mockResolvedValue(sources({ hasConsent: false, items: [] }));
    const res = await getStartSuggestions('u1');
    expect(res).toEqual({ status: 'fallback', suggestions: starterSet('de-DE') });
    expect(mocks.deleteCached).toHaveBeenCalledWith('start-suggestions:v2:u1');
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it('without a cache: starts one generation and stores its result', async () => {
    mocks.load.mockResolvedValue(sources());
    const res = await getStartSuggestions('u1');
    expect(res).toEqual({ status: 'generating', suggestions: starterSet('de-DE') });
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    await flush();
    expect(mocks.setCached).toHaveBeenCalledWith(
      'start-suggestions:v2:u1',
      expect.objectContaining({ fingerprint: sourceFingerprint(sources()) }),
      7 * 24 * 3600
    );
  });

  it('drops a suggestion whose source chat is gone', async () => {
    const s = sources();
    mocks.load.mockResolvedValue(s);
    mocks.getCached.mockResolvedValue(cacheEntry(s, FOUR));
    const res = await getStartSuggestions('u1');
    expect(res.status).toBe('ready');
    expect(res.suggestions.map((x) => x.text)).toEqual(['Eins', 'Zwei', 'Drei']);
  });

  it('drops a memory-based suggestion once memory is switched off', async () => {
    const s = sources({ memoryEnabled: false });
    mocks.load.mockResolvedValue(s);
    mocks.getCached.mockResolvedValue(
      cacheEntry(s, [...FOUR.slice(0, 3), suggestion('Gedächtnis', 'memory', 'm1')])
    );
    const res = await getStartSuggestions('u1');
    expect(res.suggestions.map((x) => x.text)).not.toContain('Gedächtnis');
  });

  it('generates once for two parallel requests', async () => {
    mocks.load.mockResolvedValue(sources());
    mocks.redisSet.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);
    const [a, b] = await Promise.all([getStartSuggestions('u1'), getStartSuggestions('u1')]);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('generating');
    expect(b.status).toBe('generating');
  });

  it('falls back when redis throws', async () => {
    mocks.load.mockResolvedValue(sources());
    mocks.redisSet.mockRejectedValue(new Error('redis down'));
    const res = await getStartSuggestions('u1');
    expect(res).toEqual({ status: 'fallback', suggestions: starterSet('de-DE') });
  });

  it('does not regenerate a fresh cache even if the sources changed', async () => {
    const s = sources();
    mocks.load.mockResolvedValue(s);
    mocks.getCached.mockResolvedValue(cacheEntry(s, FOUR, 5 * 60 * 1000, 'other'));
    const res = await getStartSuggestions('u1');
    expect(res.status).toBe('ready');
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it('regenerates an old cache when the sources changed', async () => {
    const s = sources();
    mocks.load.mockResolvedValue(s);
    mocks.getCached.mockResolvedValue(cacheEntry(s, FOUR, 31 * 60 * 1000, 'other'));
    const res = await getStartSuggestions('u1');
    expect(res.status).toBe('generating');
    expect(res.suggestions).toHaveLength(3);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
});

describe('warmStartSuggestions', () => {
  it('generates once and a following read does not start a second one', async () => {
    mocks.load.mockResolvedValue(sources());
    mocks.redisSet.mockResolvedValueOnce('OK').mockResolvedValue(null);
    await warmStartSuggestions('u1');
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    await getStartSuggestions('u1');
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });

  it('never throws', async () => {
    mocks.load.mockRejectedValue(new Error('db down'));
    await expect(warmStartSuggestions('u1')).resolves.toBeUndefined();
  });
});

describe('forgetStartSuggestions', () => {
  it('drops the cached suggestions', async () => {
    await forgetStartSuggestions('u1');
    expect(mocks.deleteCached).toHaveBeenCalledWith('start-suggestions:v2:u1');
  });
});
