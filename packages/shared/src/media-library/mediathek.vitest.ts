import { beforeEach, describe, expect, it, vi } from 'vitest';

const listMediathek = vi.fn();
vi.mock('../api/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({ content: { listMediathek } }),
}));

const { fetchMediathekPage, MEDIATHEK_SEARCH_MAX_CHARS } = await import('./mediathek.js');

const query = { typ: 'all', sort: 'newest', format: null } as const;

describe('fetchMediathekPage', () => {
  beforeEach(() => {
    listMediathek.mockReset().mockResolvedValue({ status: 200, body: { items: [] } });
  });

  it('cuts a pasted text down so the query string stays short (414 otherwise)', async () => {
    await fetchMediathekPage({ ...query, search: `  ${'Haushaltsrede '.repeat(700)}` }, 0, 50);
    const sent = listMediathek.mock.calls[0]?.[0].query.search as string;
    expect(sent).toHaveLength(MEDIATHEK_SEARCH_MAX_CHARS);
    expect(sent.startsWith('Haushaltsrede')).toBe(true);
  });

  it('keeps the query encodable when the limit falls inside an emoji', async () => {
    const prefix = 'a'.repeat(MEDIATHEK_SEARCH_MAX_CHARS - 1);
    await fetchMediathekPage({ ...query, search: prefix + '🌻' }, 0, 50);
    expect(listMediathek.mock.calls[0]?.[0].query.search).toBe(prefix);
  });

  it('leaves the search out when it is only whitespace', async () => {
    await fetchMediathekPage({ ...query, search: '   ' }, 0, 50);
    expect(listMediathek.mock.calls[0]?.[0].query).not.toHaveProperty('search');
  });

  it('asks for sites only when the caller draws them', async () => {
    await fetchMediathekPage({ ...query, search: '' }, 0, 50);
    expect(listMediathek.mock.calls[0]?.[0].query).not.toHaveProperty('sites');
    await fetchMediathekPage({ ...query, search: '', sites: true }, 0, 50);
    expect(listMediathek.mock.calls[1]?.[0].query.sites).toBe('1');
  });
});
