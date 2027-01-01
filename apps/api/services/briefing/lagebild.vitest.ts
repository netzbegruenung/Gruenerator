import { describe, expect, it } from 'vitest';

import { buildCandidates, validateLagebildOutput } from './lagebild.js';

import type { MonitorArticle, TopicScore } from '../monitor/types.js';

const article = (url: string, title: string, source = 'tagesschau'): MonitorArticle => ({
  url,
  title,
  source,
  publishedAt: null,
  excerpt: '',
  locale: 'de',
  topics: {},
  primaryTopic: null,
});

describe('validateLagebildOutput', () => {
  const topics: TopicScore[] = [
    {
      topic: 'klima',
      score: 0.9,
      articleCount: 3,
      topArticles: [
        article(
          'https://www.tagesschau.de/1',
          'Klimagipfel beginnt',
          'tagesschau.de - Die Nachrichten der ARD'
        ),
      ],
    },
  ];
  const candidates = buildCandidates(
    [article('https://www.spiegel.de/p', 'Grüne fordern X', 'DER SPIEGEL - Schlagzeilen')],
    topics
  );

  it('shows the original headline and the domain, whatever text the model adds', () => {
    const result = validateLagebildOutput(
      { items: [{ sourceId: 'q1', text: 'Robert Özdemir fordert alles.' }, { sourceId: 'q2' }] },
      candidates
    );
    expect(result).toEqual({
      ok: true,
      value: [
        {
          kind: 'partei',
          topic: null,
          text: 'Grüne fordern X',
          url: 'https://www.spiegel.de/p',
          source: 'spiegel.de',
        },
        {
          kind: 'welt',
          topic: 'klima',
          text: 'Klimagipfel beginnt',
          url: 'https://www.tagesschau.de/1',
          source: 'tagesschau.de',
        },
      ],
    });
  });

  it('rejects an invented source', () => {
    expect(validateLagebildOutput({ items: [{ sourceId: 'q9' }] }, candidates).ok).toBe(false);
  });

  it('keeps at most two lines per kind and skips duplicates', () => {
    const result = validateLagebildOutput(
      { items: [{ sourceId: 'q1' }, { sourceId: 'q1' }, { sourceId: 'q2' }] },
      candidates
    );
    expect(result.ok && result.value.map((i) => i.url)).toEqual([
      'https://www.spiegel.de/p',
      'https://www.tagesschau.de/1',
    ]);
  });
});

describe('toPartyNewsItem', () => {
  it('maps a corpus payload and drops incomplete ones', async () => {
    const { toPartyNewsItem } = await import('./partyNews.js');
    expect(
      toPartyNewsItem(
        {
          title: ' Klimabonus ',
          source_url: 'https://gruene.at/x',
          published_at: '2026-11-05T09:00:00Z',
        },
        'gruene.at'
      )
    ).toEqual({
      title: 'Klimabonus',
      url: 'https://gruene.at/x',
      sourceName: 'gruene.at',
      day: '2026-11-05',
    });
    expect(toPartyNewsItem({ title: 'X', source_url: 'https://y' }, 'gruene.de')).toBeNull();
  });
});
