import { describe, expect, it } from 'vitest';

import { HttpStatusError } from '../../../base/BaseScraper.js';

import { buildWpApiUrl, findUnknownWpCategories } from './WpApiExtractor.js';

describe('buildWpApiUrl', () => {
  it('includes categories_exclude when excludeCategoryIds is configured', () => {
    const url = buildWpApiUrl('https://example.de', '1,2', 1, 100, [122], '');

    expect(url).toContain('categories_exclude=122');
  });

  it('joins multiple excludeCategoryIds with a comma', () => {
    const url = buildWpApiUrl('https://example.de', '1,2', 1, 100, [122, 7], '');

    expect(url).toContain('categories_exclude=122,7');
  });

  it('omits categories_exclude when not configured', () => {
    const url = buildWpApiUrl('https://example.de', '1,2', 1, 100, undefined, '');

    expect(url).not.toContain('categories_exclude');
  });

  it('omits categories_exclude when the array is empty', () => {
    const url = buildWpApiUrl('https://example.de', '1,2', 1, 100, [], '');

    expect(url).not.toContain('categories_exclude');
  });
});

describe('findUnknownWpCategories', () => {
  const site =
    (statuses: Record<string, number>) =>
    async (url: string): Promise<Response> => {
      const status = statuses[/categories\/(\d+)/.exec(url)![1]] ?? 200;
      if (status !== 200) throw new HttpStatusError(status);
      return new Response('{}');
    };

  it('reports one dead category among several, including excluded ones', async () => {
    const messages = await findUnknownWpCategories(
      'https://example.de',
      { categoryIds: [19, 29], excludeCategoryIds: [122] },
      site({ 29: 404, 122: 404 })
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain('category 29');
    expect(messages[1]).toContain('category 122');
  });

  it('stays silent for known categories and for outages', async () => {
    const wpApi = { categoryId: 9 };
    expect(await findUnknownWpCategories('https://example.de', wpApi, site({}))).toEqual([]);
    expect(await findUnknownWpCategories('https://example.de', wpApi, site({ 9: 503 }))).toEqual(
      []
    );
  });
});
