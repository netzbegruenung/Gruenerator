/**
 * The Staan adapter closes the API's gaps itself — no date filter, no Austrian
 * market, ten results a page, a 400-char query limit, include and exclude lists
 * that exclude each other. Each of those is pinned here against a stubbed
 * `fetch`, so a change to the request shape shows up as a failing test rather
 * than as a quietly narrower search.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../usage/UsageTrackingService.js', () => ({ recordOperation: vi.fn() }));

const { staanAdapter, _resetStaanForTests } = await import('./staan.js');
const { env } = await import('../../../../config/env.js');

interface StaanResult {
  title: string;
  url: string;
  snippet?: string;
  published_date?: string;
  extra_snippets?: Array<{ chunk: string; score: number }>;
  full_content?: { text: string; length: number };
}

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function respond(results: StaanResult[], status = 201): Response {
  return new Response(JSON.stringify({ web: { results } }), { status });
}

function sentBodies(): Array<Record<string, unknown>> {
  return fetchMock.mock.calls.map(
    ([, init]) => JSON.parse(String(init.body)) as Record<string, unknown>
  );
}

function result(n: number, extra: Partial<StaanResult> = {}): StaanResult {
  return { title: `T${n}`, url: `https://site${n}.de/a`, snippet: `snippet ${n}`, ...extra };
}

const KEY = env.STAAN_API_KEY;

beforeEach(() => {
  _resetStaanForTests();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(respond([result(1)]));
  vi.stubGlobal('fetch', fetchMock);
  env.STAAN_API_KEY = 'stn_test';
});
afterEach(() => {
  vi.unstubAllGlobals();
  env.STAAN_API_KEY = KEY;
});

describe('mode by depth', () => {
  it('fast without a time window is the plain list', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 5, depth: 'fast' });
    expect(sentBodies()[0]).not.toHaveProperty('extra_snippets');
    expect(sentBodies()[0]).not.toHaveProperty('full_content');
  });

  it('standard asks for the passages', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 5 });
    expect(sentBodies()[0]).toMatchObject({ extra_snippets: true, max_snippets: 3 });
  });

  it('a dated fast search still fetches pages — the date only exists then', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 5, depth: 'fast', fromDate: '2026-01-01' });
    expect(sentBodies()[0]).toMatchObject({ extra_snippets: true });
  });

  it('deep asks for passages and the whole page, and hands both on', async () => {
    fetchMock.mockResolvedValue(
      respond([
        result(1, {
          extra_snippets: [{ chunk: 'the passage', score: 0.9 }],
          full_content: { text: '# Page\n\nfull text', length: 17 },
        }),
      ])
    );
    const hits = await staanAdapter.search({ query: 'q', maxResults: 5, depth: 'deep' });
    expect(sentBodies()[0]).toMatchObject({ extra_snippets: true, full_content: 'markdown' });
    expect(hits[0]).toMatchObject({ content: 'the passage', fullText: '# Page\n\nfull text' });
  });

  it('falls back to the snippet when a page could not be fetched', async () => {
    const hits = await staanAdapter.search({ query: 'q', maxResults: 5 });
    expect(hits[0]?.content).toBe('snippet 1');
    expect(hits[0]?.fullText).toBeNull();
  });
});

describe('pages', () => {
  it('asks one page for up to ten results', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('adds a second page for breadth, at the next offset', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 10, adjacentSearches: true });
    expect(sentBodies().map((b) => b.offset)).toEqual([0, 10]);
  });

  it('merges several pages by passage score, not page order', async () => {
    fetchMock
      .mockResolvedValueOnce(
        respond([result(1, { extra_snippets: [{ chunk: 'weak', score: 0.2 }] })])
      )
      .mockResolvedValueOnce(
        respond([result(2, { extra_snippets: [{ chunk: 'strong', score: 0.8 }] })])
      );
    const hits = await staanAdapter.search({ query: 'q', maxResults: 20 });
    expect(hits.map((h) => h.content)).toEqual(['strong', 'weak']);
  });

  it('keeps page one when a later page fails', async () => {
    fetchMock.mockResolvedValueOnce(respond([result(1)])).mockRejectedValueOnce(new Error('reset'));
    const hits = await staanAdapter.search({ query: 'q', maxResults: 20 });
    expect(hits).toHaveLength(1);
  });

  it('throws when page one fails, so the chain can fall back', async () => {
    fetchMock.mockResolvedValue(new Response('down', { status: 503 }));
    await expect(staanAdapter.search({ query: 'q', maxResults: 5 })).rejects.toThrow('HTTP 503');
  });

  it('throws on zero results instead of returning an empty answer', async () => {
    fetchMock.mockResolvedValue(respond([]));
    await expect(staanAdapter.search({ query: 'q', maxResults: 5 })).rejects.toThrow(
      'zero results'
    );
  });
});

describe('what the API cannot do', () => {
  it('always asks the German market — de-at is a 400', async () => {
    await staanAdapter.search({ query: 'q', maxResults: 5, locale: 'de-AT' });
    expect(sentBodies()[0]).toMatchObject({ market: 'de-de' });
  });

  it('cuts a long query at a word boundary under 400 characters', async () => {
    const long = Array.from({ length: 120 }, (_, i) => `wort${i}`).join(' ');
    await staanAdapter.search({ query: long, maxResults: 5 });
    const q = String(sentBodies()[0]?.q);
    expect(q.length).toBeLessThanOrEqual(400);
    expect(long.startsWith(q)).toBe(true);
    expect(long[q.length]).toBe(' ');
  });

  it('sends an include scope and drops the excludes — upstream allows one list', async () => {
    await staanAdapter.search({
      query: 'q',
      maxResults: 5,
      includeDomains: ['zeit.de'],
      excludeDomains: ['spam.de'],
    });
    expect(sentBodies()[0]).toMatchObject({ include_domains: ['zeit.de'] });
    expect(sentBodies()[0]).not.toHaveProperty('exclude_domains');
  });

  it('filters excluded hosts after the call too', async () => {
    fetchMock.mockResolvedValue(respond([result(1, { url: 'https://www.spam.de/x' }), result(2)]));
    const hits = await staanAdapter.search({
      query: 'q',
      maxResults: 5,
      excludeDomains: ['spam.de'],
    });
    expect(hits.map((h) => h.url)).toEqual(['https://site2.de/a']);
  });

  it('throws when the block list empties the page, so the chain can fall back', async () => {
    fetchMock.mockResolvedValue(respond([result(1, { url: 'https://www.spam.de/x' })]));
    await expect(
      staanAdapter.search({ query: 'q', maxResults: 5, excludeDomains: ['spam.de'] })
    ).rejects.toThrow('block list');
  });

  it('answers empty when only the time window empties the page', async () => {
    fetchMock.mockResolvedValue(respond([result(1, { published_date: '2025-06-01T00:00:00Z' })]));
    const hits = await staanAdapter.search({ query: 'q', maxResults: 5, fromDate: '2026-01-01' });
    expect(hits).toEqual([]);
  });

  it('applies a time window on published_date and keeps undated pages', async () => {
    fetchMock.mockResolvedValue(
      respond([
        result(1, { published_date: '2025-06-01T00:00:00Z' }),
        result(2, { published_date: '2026-03-01T00:00:00Z' }),
        result(3),
      ])
    );
    const hits = await staanAdapter.search({ query: 'q', maxResults: 5, fromDate: '2026-01-01' });
    expect(hits.map((h) => h.url)).toEqual(['https://site2.de/a', 'https://site3.de/a']);
  });

  it('counts the whole toDate day', async () => {
    fetchMock.mockResolvedValue(respond([result(1, { published_date: '2026-03-01T18:00:00Z' })]));
    const hits = await staanAdapter.search({ query: 'q', maxResults: 5, toDate: '2026-03-01' });
    expect(hits).toHaveLength(1);
  });
});

describe('availability', () => {
  it('needs a key', () => {
    delete env.STAAN_API_KEY;
    expect(staanAdapter.available()).toBe(false);
  });

  it('refuses more than four pages of results', () => {
    expect(staanAdapter.unsupported({ query: 'q', maxResults: 41 })).not.toBeNull();
    expect(staanAdapter.unsupported({ query: 'q', maxResults: 40 })).toBeNull();
  });
});
