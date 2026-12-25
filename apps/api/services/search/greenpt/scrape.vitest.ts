/**
 * GreenPT's scraper is the rescue for pages our own crawler cannot read
 * (trends24 answers production with 403). Pinned: which format is asked for,
 * that `markdown` drops navigation and `rawHtml` does not, and that an empty
 * page is an error — a rescue that returns "" would read as "page is empty".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../config/env.js', () => ({
  env: { GREENPT_API_KEY: 'test-key', LOG_LEVEL: 'warn' },
}));
vi.mock('../../usage/UsageTrackingService.js', () => ({ recordOperation: vi.fn() }));

const { scrapePage, ScrapeEmptyError, _resetGreenPTScrapeForTests } = await import('./scrape.js');

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', fetchMock);

function page(data: Record<string, string>): Response {
  return new Response(JSON.stringify({ success: true, data }), { status: 200 });
}

function sentBody(): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1];
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

beforeEach(() => {
  fetchMock.mockReset();
  _resetGreenPTScrapeForTests();
});

describe('scrapePage', () => {
  it('asks for the main content as markdown', async () => {
    fetchMock.mockResolvedValue(page({ markdown: '# Titel\n\nText' }));
    await expect(scrapePage('https://a.de/x', 'markdown')).resolves.toBe('# Titel\n\nText');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.greenpt.ai/v1/tools/crawl/scrape');
    expect(sentBody()).toEqual({
      url: 'https://a.de/x',
      formats: ['markdown'],
      onlyMainContent: true,
    });
  });

  it('asks for the untouched document as raw HTML', async () => {
    fetchMock.mockResolvedValue(page({ rawHtml: '<html><a class=trend-link>X</a></html>' }));
    await expect(scrapePage('https://trends24.in/germany/', 'rawHtml')).resolves.toContain(
      'trend-link'
    );
    expect(sentBody()).toMatchObject({ formats: ['rawHtml'], onlyMainContent: false });
  });

  it('treats an empty page as an error, not as content', async () => {
    fetchMock.mockResolvedValue(page({ markdown: '   ' }));
    await expect(scrapePage('https://a.de/x', 'markdown')).rejects.toBeInstanceOf(ScrapeEmptyError);
  });

  it('surfaces an HTTP error', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }));
    await expect(scrapePage('https://a.de/x', 'markdown')).rejects.toThrow('HTTP 500');
  });
});
