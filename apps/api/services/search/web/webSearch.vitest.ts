/**
 * The facade's promise is that swapping engines is a config change: the order
 * comes from `WEB_SEARCH_CHAIN`, an engine that cannot honour a constraint is
 * skipped rather than asked, and a failing engine hands over to the next. These
 * tests drive the real facade with both engine adapters replaced.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';

import type { ProviderAdapter, WebSearchHit, WebSearchRequest } from './types.js';

function hit(url: string): WebSearchHit {
  return { title: url, url, content: 'text', fullText: null, date: null };
}

type FakeAdapter = ProviderAdapter & {
  search: Mock<(req: WebSearchRequest) => Promise<WebSearchHit[]>>;
  isAvailable: boolean;
  refuse: string | null;
};

function fakeAdapter(): FakeAdapter {
  const adapter: FakeAdapter = {
    isAvailable: true,
    refuse: null,
    available: () => adapter.isAvailable,
    unsupported: () => adapter.refuse,
    search: vi.fn<(req: WebSearchRequest) => Promise<WebSearchHit[]>>(),
  };
  return adapter;
}

const staan = fakeAdapter();
const greenpt = fakeAdapter();
vi.mock('./providers/staan.js', () => ({ staanAdapter: staan }));
vi.mock('./providers/greenpt.js', () => ({ greenptAdapter: greenpt }));

const { webSearch, canWebSearch, NoWebSearchProviderError } = await import('./webSearch.js');
const { env } = await import('../../../config/env.js');

const DEFAULT_CHAIN = env.WEB_SEARCH_CHAIN;

beforeEach(() => {
  for (const a of [staan, greenpt]) {
    a.search.mockReset();
    a.isAvailable = true;
    a.refuse = null;
  }
  env.WEB_SEARCH_CHAIN = ['staan', 'greenpt'];
  staan.search.mockResolvedValue([hit('https://staan.test/1')]);
  greenpt.search.mockResolvedValue([hit('https://greenpt.test/1')]);
});
afterEach(() => {
  env.WEB_SEARCH_CHAIN = DEFAULT_CHAIN;
});

describe('the chain decides, not the caller', () => {
  it('asks the first engine in WEB_SEARCH_CHAIN', async () => {
    const res = await webSearch({ query: 'q', maxResults: 5 });
    expect(res.provider).toBe('staan');
    expect(greenpt.search).not.toHaveBeenCalled();
  });

  it('follows a reordered chain', async () => {
    env.WEB_SEARCH_CHAIN = ['greenpt', 'staan'];
    const res = await webSearch({ query: 'q', maxResults: 5 });
    expect(res.provider).toBe('greenpt');
    expect(staan.search).not.toHaveBeenCalled();
  });

  it('never asks an engine that is not in the chain', async () => {
    env.WEB_SEARCH_CHAIN = ['staan'];
    staan.search.mockRejectedValue(new Error('down'));
    await expect(webSearch({ query: 'q', maxResults: 5 })).rejects.toThrow('down');
    expect(greenpt.search).not.toHaveBeenCalled();
  });

  it('skips an engine without a key', async () => {
    staan.isAvailable = false;
    const res = await webSearch({ query: 'q', maxResults: 5 });
    expect(res.provider).toBe('greenpt');
    expect(staan.search).not.toHaveBeenCalled();
  });
});

describe('an engine that cannot honour a constraint is skipped, not asked', () => {
  it('hands the request to the next engine that can', async () => {
    staan.refuse = 'deep';
    const res = await webSearch({ query: 'q', maxResults: 5, depth: 'deep' });
    expect(res.provider).toBe('greenpt');
    expect(staan.search).not.toHaveBeenCalled();
  });

  it('fails without asking anyone when no engine can', async () => {
    staan.refuse = 'domain scope';
    greenpt.refuse = 'domain scope';
    await expect(
      webSearch({ query: 'q', maxResults: 5, includeDomains: ['zeit.de'] })
    ).rejects.toBeInstanceOf(NoWebSearchProviderError);
    expect(staan.search).not.toHaveBeenCalled();
    expect(greenpt.search).not.toHaveBeenCalled();
  });

  it('canWebSearch answers the same question without asking anyone', () => {
    greenpt.refuse = 'deep';
    expect(canWebSearch({ query: 'q', maxResults: 5, depth: 'deep' })).toBe(true);
    staan.isAvailable = false;
    expect(canWebSearch({ query: 'q', maxResults: 5, depth: 'deep' })).toBe(false);
    expect(staan.search).not.toHaveBeenCalled();
    expect(greenpt.search).not.toHaveBeenCalled();
  });
});

describe('a failing engine hands over', () => {
  it('falls back to the next engine when the first throws', async () => {
    staan.search.mockRejectedValue(new Error('Staan: HTTP 503'));
    const res = await webSearch({ query: 'q', maxResults: 5 });
    expect(res.provider).toBe('greenpt');
  });

  it('rethrows the last error when every engine fails', async () => {
    staan.search.mockRejectedValue(new Error('first'));
    greenpt.search.mockRejectedValue(new Error('second'));
    await expect(webSearch({ query: 'q', maxResults: 5 })).rejects.toThrow('second');
  });
});

describe('the request the engine sees', () => {
  it('cuts the hits to maxResults', async () => {
    staan.search.mockResolvedValue([1, 2, 3, 4].map((i) => hit(`https://staan.test/${i}`)));
    const res = await webSearch({ query: 'q', maxResults: 2 });
    expect(res.hits).toHaveLength(2);
  });

  it('localizes an Austrian query before any engine sees it', async () => {
    await webSearch({ query: 'Mietpreisbremse', maxResults: 5, locale: 'de-AT' });
    expect(staan.search.mock.calls[0]?.[0].query).toBe('Mietpreisbremse Österreich');
  });
});
