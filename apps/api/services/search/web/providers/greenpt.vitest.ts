/**
 * GreenPT is the backup engine behind Staan. It is only correct if it stays out
 * of the way of every search that needs something it cannot do: its results
 * carry no date and no page text, it has no domain scope and a result ceiling —
 * and it accepts unknown parameters silently, so a wrongly-routed search does
 * not fail, it quietly returns something narrower than what was asked for.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const greenptWebSearch = vi.fn();
let configured = true;
vi.mock('../../greenpt/client.js', () => ({ greenptConfigured: () => configured }));
vi.mock('../../greenpt/search.js', () => ({
  greenptWebSearch: (...args: unknown[]) => greenptWebSearch(...args) as unknown,
  GREENPT_MAX_RESULTS: 20,
}));

const { greenptAdapter } = await import('./greenpt.js');

const hit = (n: number, url = `https://gp.de/${n}`) => ({
  url,
  title: `GreenPT ${n}`,
  description: `Auszug ${n}`,
});

beforeEach(() => {
  greenptWebSearch.mockReset();
  greenptWebSearch.mockResolvedValue([hit(1), hit(2)]);
  configured = true;
});

describe('what GreenPT refuses', () => {
  it.each([
    ['the deep tier', { depth: 'deep' as const }],
    ['a site scope', { includeDomains: ['zeit.de'] }],
    ['a date window', { fromDate: '2026-01-01' }],
    ['an upper date bound', { toDate: '2026-06-01' }],
    ['more results than its ceiling', { maxResults: 21 }],
  ])('%s', (_label, extra) => {
    expect(greenptAdapter.unsupported({ query: 'q', maxResults: 10, ...extra })).not.toBeNull();
  });

  it('serves the default depth with snippets, so the normal case survives a Staan outage', () => {
    expect(
      greenptAdapter.unsupported({ query: 'q', maxResults: 10, depth: 'standard' })
    ).toBeNull();
  });

  it('is unavailable without a key', () => {
    configured = false;
    expect(greenptAdapter.available()).toBe(false);
  });
});

describe('search', () => {
  it('maps hits without a date or page text — an invented date would be scored as recency', async () => {
    const hits = await greenptAdapter.search({ query: 'q', maxResults: 5 });
    expect(hits[0]).toEqual({
      title: 'GreenPT 1',
      url: 'https://gp.de/1',
      content: 'Auszug 1',
      fullText: null,
      date: null,
    });
  });

  it('drops blocked hosts, asking for a little headroom first', async () => {
    greenptWebSearch.mockResolvedValue([hit(1), hit(2, 'https://www.amazon.de/x')]);
    const hits = await greenptAdapter.search({
      query: 'q',
      maxResults: 5,
      excludeDomains: ['amazon.de'],
    });
    expect(hits.map((h) => h.url)).toEqual(['https://gp.de/1']);
    expect(greenptWebSearch).toHaveBeenCalledWith(expect.objectContaining({ maxResults: 10 }));
  });

  it('fails when every hit was blocked — an empty answer reads as "nothing on this"', async () => {
    greenptWebSearch.mockResolvedValue([hit(1, 'https://amazon.de/x')]);
    await expect(
      greenptAdapter.search({ query: 'q', maxResults: 5, excludeDomains: ['amazon.de'] })
    ).rejects.toThrow('block list');
  });

  it('asks Austria for an Austrian search', async () => {
    await greenptAdapter.search({ query: 'q', maxResults: 5, locale: 'de-AT' });
    expect(greenptWebSearch).toHaveBeenCalledWith(expect.objectContaining({ country: 'at' }));
  });
});
