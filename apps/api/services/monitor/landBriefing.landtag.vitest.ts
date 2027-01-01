import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getLandBriefing } from './landBriefing.js';

const scroll = vi.fn();
const count = vi.fn();
vi.mock('../../database/services/QdrantService/index.js', () => ({
  getQdrantInstance: () => ({
    init: async () => {},
    isContentAvailable: () => true,
    readClient: () => ({ scroll, count }),
  }),
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ ensureInitialized: async () => {}, query: async () => [] }),
}));
vi.mock('../../utils/redis/jsonCache.js', () => ({
  getCachedJson: async () => null,
  setCachedJson: async () => {},
}));
vi.mock('./ContentSyncEventsService.js', () => ({ getRecentLvArticlesFor: async () => [] }));
vi.mock('./PolitProService.js', () => ({ getPolitProPolls: async () => null }));

beforeEach(() => vi.clearAllMocks());

describe('getLandBriefing — Landtag', () => {
  it('lists the newest documents and keeps procedural types out of the query', async () => {
    const doc = (title: string, published_at: string) => ({
      payload: { title, source_url: `https://x/${title}`, doc_type: 'Antrag', published_at },
    });
    scroll.mockResolvedValue({ points: [doc('alt', '2026-12-28'), doc('neu', '2026-12-30')] });

    const { landtag } = await getLandBriefing('bayern');

    expect(landtag?.map((d) => d.title)).toEqual(['neu', 'alt']);
    expect(scroll.mock.calls[0]![0]).toBe('landtag_bayern_documents');
    expect(scroll.mock.calls[0]![1].filter.must_not[0].match.any).toContain('Änderungsantrag');
  });

  it('tells a quiet week (empty list) from a notebook that was never filled (null)', async () => {
    scroll.mockResolvedValue({ points: [] });
    count.mockResolvedValueOnce({ count: 4711 });
    expect((await getLandBriefing('bayern')).landtag).toEqual([]);

    count.mockResolvedValueOnce({ count: 0 });
    expect((await getLandBriefing('bayern')).landtag).toBeNull();
  });
});
