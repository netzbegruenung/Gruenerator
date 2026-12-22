import { beforeEach, describe, expect, it, vi } from 'vitest';

const { known, listed } = vi.hoisted(() => ({
  known: new Map<string, Record<string, unknown>>(),
  listed: [] as Record<string, string>[],
}));

vi.mock('../../../../config/env.js', () => ({ env: { PARDOK_API_KEY: 'test' } }));
vi.mock('../../../mistral/index.js', () => ({ mistralEmbeddingService: { init: vi.fn() } }));
vi.mock('../../base/BaseScraper.js', () => ({ BaseScraper: class {} }));
vi.mock('../../parliament/index.js', () => ({
  PoliteGate: class {},
  ParliamentStore: class {
    loadKnown = async () => known;
  },
  runPool: vi.fn(),
}));
vi.mock('./pardokClient.js', () => ({
  PARDOK_ENDPOINTS: { drucksache: 'drucksache' },
  PardokClient: class {
    list = async (_part: string, filters: Record<string, string>) => {
      listed.push(filters);
      return 1;
    };
  },
}));

const { LandtagBerlinScraper } = await import('./LandtagBerlinScraper.js');

beforeEach(() => {
  known.clear();
  listed.length = 0;
});

describe('LandtagBerlinScraper.run', () => {
  it('reports an empty collection as an error instead of a clean zero', async () => {
    const summary = await new LandtagBerlinScraper().run({ mode: 'incremental' });
    expect(summary.failed).toBe(1);
    expect(summary.errors[0]).toContain('backfill-landtag-berlin.ts');
    expect(listed).toEqual([]);
  });

  it('asks PARDOK for the new and the previous Wahlperiode', async () => {
    known.set('agh-s19-1', {});
    await new LandtagBerlinScraper().run({ mode: 'incremental' });
    expect(listed.map((f) => f['f.wahlperiode'])).toEqual(['20', '19']);
  });
});
