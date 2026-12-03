import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import { DEFAULT_MAX_RESULT_CHARS } from '../services/agenticLoop/wrapTools.js';

import { briefingLesenInputSchema, makeBriefingLesenTool } from './briefingLesenTool.js';

const findArticles = vi.fn();
const getKeywordArticles = vi.fn();
const getLatestSnapshot = vi.fn();
const searchArticlesByKeywords = vi.fn();
vi.mock('../../../services/monitor/MonitorService.js', () => ({
  findArticles: (...a: unknown[]) => findArticles(...a),
  getKeywordArticles: (...a: unknown[]) => getKeywordArticles(...a),
  getLatestSnapshot: (...a: unknown[]) => getLatestSnapshot(...a),
  searchArticlesByKeywords: (...a: unknown[]) => searchArticlesByKeywords(...a),
}));
const getRecentLvArticlesFor = vi.fn();
const getWhatHappened = vi.fn();
vi.mock('../../../services/monitor/ContentSyncEventsService.js', () => ({
  getRecentLvArticlesFor: (...a: unknown[]) => getRecentLvArticlesFor(...a),
  getWhatHappened: (...a: unknown[]) => getWhatHappened(...a),
}));
const getLandBriefing = vi.fn();
vi.mock('../../../services/monitor/landBriefing.js', () => ({
  getLandBriefing: (...a: unknown[]) => getLandBriefing(...a),
}));

type Out = Record<string, unknown> & {
  results?: Array<Record<string, unknown>>;
  hinweis?: string;
  fehlerArt?: string;
  error?: string;
  sources?: string;
};

function run(input: unknown, userLocale: 'de-DE' | 'de-AT' = 'de-DE') {
  const sourceRegistry = createSourceRegistry();
  const tool = makeBriefingLesenTool({ sourceRegistry, state: { userLocale } });
  const out = (
    tool as { execute: (i: unknown, o: { toolCallId: string }) => Promise<Out> }
  ).execute(briefingLesenInputSchema.parse(input), { toolCallId: 'c1' });
  return { out, sourceRegistry };
}

const article = (n: number, over: Record<string, unknown> = {}) => ({
  url: `https://news.example/${n}`,
  title: `Meldung ${n}`,
  source: 'tagesschau.de',
  publishedAt: '2026-12-03T08:00:00Z',
  excerpt: '',
  locale: 'de',
  topics: {},
  primaryTopic: 'klima',
  ...over,
});

const lvArticle = (n: number) => ({
  title: `LV-Beitrag ${n}`,
  sourceUrl: `https://gruene-bayern.de/${n}`,
  sourceGroupId: 'landesverbaende',
  sourceName: 'GRÜNE Bayern',
  excerpt: 'Anriss',
  landesverband: 'BY',
  collection: 'landesverbaende_documents',
  eventType: 'stored',
  publishedAt: '2026-12-02T10:00:00Z',
  indexedAt: '2026-12-02T11:00:00Z',
  syncRunUrl: null,
});

const snapshot = {
  id: 's1',
  createdAt: '2026-12-03T09:15:00Z',
  topics: [
    { topic: 'wohnen', score: 1, articleCount: 4, topArticles: [] },
    { topic: 'klima', score: 2, articleCount: 9, topArticles: [] },
    { topic: 'bildung', score: 0, articleCount: 0, topArticles: [] },
  ],
  keywords: [
    { keyword: 'Klimageld', count: 12, topic: 'klima' },
    { keyword: 'Mietpreisbremse', count: 7, topic: 'wohnen' },
  ],
  socialTrends: [
    { rank: 2, name: '#Haushalt', url: 'https://x.com/search?q=Haushalt' },
    { rank: 1, name: '#Klimageld', url: 'https://x.com/search?q=Klimageld' },
  ],
  totalArticles: 13,
  sources: [],
  articlesByLocale: { de: 13, at: 0 },
};

beforeEach(() => {
  vi.clearAllMocks();
  getLatestSnapshot.mockResolvedValue(snapshot);
  getKeywordArticles.mockResolvedValue({ keywords: [], articles: [article(1), article(2)] });
  searchArticlesByKeywords.mockResolvedValue([article(2), article(3)]);
  getWhatHappened.mockResolvedValue({
    days: [
      {
        date: '2026-12-02',
        counts: { stored: 2, updated: 0 },
        articles: [lvArticle(1), lvArticle(2)],
      },
    ],
    totalCount: 2,
    sourceGroups: [],
    landesverbaende: [],
  });
  getRecentLvArticlesFor.mockResolvedValue([lvArticle(9)]);
  findArticles.mockResolvedValue([article(5)]);
});

describe('briefing_lesen — Lage', () => {
  it('liest alle deutschen Bereiche, sortiert Themen und Trends und dedupliziert Meldungen', async () => {
    const { out, sourceRegistry } = run({});
    const result = await out;

    expect(getLatestSnapshot).toHaveBeenCalledWith('de');
    expect(result.themen).toEqual([
      '1. Klima & Umwelt (9 Meldungen)',
      '2. Wohnen & Bauen (4 Meldungen)',
    ]);
    expect(result.schlagwoerter).toEqual(['Klimageld', 'Mietpreisbremse']);
    expect(result.x_trends).toEqual(['#Klimageld', '#Haushalt']);
    expect(result.results?.map((r) => r.url)).toEqual([
      'https://news.example/1',
      'https://news.example/2',
      'https://news.example/3',
      'https://gruene-bayern.de/1',
      'https://gruene-bayern.de/2',
    ]);
    expect(result.results?.[0]).not.toHaveProperty('anriss');
    expect(result.stand).toBe(snapshot.createdAt);

    // Ins Register: jede Meldung mit URL (ohne Anriss gilt der Titel als Inhalt),
    // die Wortlisten als Notiz — das Antwortmodell im Split-Modus liest nur das Register.
    expect(sourceRegistry.getCitations().map((c) => c.url)).toContain('https://news.example/1');
    const block = sourceRegistry.renderAll();
    expect(block).toContain('Klima & Umwelt (9 Meldungen)');
    expect(block).toContain('#Klimageld');
    expect(result.sources).toContain('https://gruene-bayern.de/1');
  });

  it('nimmt für eine österreichische Person Österreich und lässt die Landesverbände weg', async () => {
    const result = await run({}, 'de-AT').out;

    expect(getLatestSnapshot).toHaveBeenCalledWith('at');
    expect(getKeywordArticles).toHaveBeenCalledWith('at', 4);
    expect(searchArticlesByKeywords.mock.calls[0]?.[1]).toBe('at');
    expect(getWhatHappened).not.toHaveBeenCalled();
    expect(result.hinweis).toBeUndefined();
  });

  it('sagt es, wenn Landesverbände für Österreich ausdrücklich gefragt sind', async () => {
    const result = await run({ region: 'at', bereiche: ['landesverbaende'] }).out;

    expect(getWhatHappened).not.toHaveBeenCalled();
    expect(result.resultCount).toBe(0);
    expect(result.hinweis).toContain('nur für Deutschland');
  });

  it('liest nur die gewählten Bereiche', async () => {
    const result = await run({ bereiche: ['x_trends'] }).out;

    expect(result.x_trends).toEqual(['#Klimageld', '#Haushalt']);
    expect(result.themen).toBeUndefined();
    expect(getKeywordArticles).not.toHaveBeenCalled();
    expect(searchArticlesByKeywords).not.toHaveBeenCalled();
    expect(getWhatHappened).not.toHaveBeenCalled();
  });

  it('filtert einen Landesverband über seine Partei- und Fraktionskürzel und den Zeitraum', async () => {
    const result = await run({ landesverband: 'bayern', zeitraum_tage: 3 }).out;

    expect(getRecentLvArticlesFor).toHaveBeenCalledWith(['BY', 'BY-F'], 3, 4);
    expect(getLatestSnapshot).not.toHaveBeenCalled();
    expect(result.results?.map((r) => r.bereich)).toEqual(['landesverbaende']);
    expect(result.filter).toContain('Landesverband Bayern');
  });

  it('reicht den Zeitraum an „Über die Grünen" weiter', async () => {
    await run({ bereiche: ['gruene'], zeitraum_tage: 3 }).out;

    expect(searchArticlesByKeywords.mock.calls[0]?.[4]).toBe(73);
  });
});

describe('briefing_lesen — Landesansicht', () => {
  const landBriefing = {
    land: 'nordrhein-westfalen',
    createdAt: '2026-12-03T09:20:00Z',
    totalArticles: 2,
    classifiedArticles: 2,
    sources: [],
    topics: [{ topic: 'wohnen', score: 1, articleCount: 2, topArticles: [] }],
    keywords: [{ keyword: 'Ruhrgebiet', count: 3, topic: 'wohnen' }],
    important: [article(7)],
    greens: [article(8)],
    poll: { parliament: 'nordrhein-westfalen' },
    landesverband: [lvArticle(4)],
    landtag: [
      {
        title: 'Antrag zur Wärmewende',
        url: 'https://landtag.nrw.de/d1',
        docType: 'Antrag',
        parties: ['GRÜNE'],
        documentNumber: '18/123',
        publishedAt: '2026-12-01',
      },
    ],
  };

  it('liest die Landesansicht samt Landtag, ohne Umfrage und mit Hinweis zu X-Trends', async () => {
    getLandBriefing.mockResolvedValue(landBriefing);
    const result = await run({
      land: 'nordrhein-westfalen',
      bereiche: ['themen', 'x_trends', 'landtag', 'wichtig'],
    }).out;

    expect(getLatestSnapshot).not.toHaveBeenCalled();
    expect(result.themen).toEqual(['1. Wohnen & Bauen (2 Meldungen)']);
    expect(result.results?.map((r) => r.bereich)).toEqual(['wichtig', 'landtag']);
    expect(JSON.stringify(result)).not.toContain('poll');
    expect(result.hinweis).toContain('X-Trends gibt es nur bundesweit');
  });

  it('nimmt die Region des Landes, nicht die der Person', async () => {
    getLandBriefing.mockResolvedValue({
      ...landBriefing,
      land: 'steiermark',
      landesverband: null,
      landtag: null,
    });
    const result = await run({ land: 'steiermark', bereiche: ['landtag'] }).out;

    expect(result.resultCount).toBe(0);
    expect(result.hinweis).toContain('angewandte Filter: steiermark');
    expect(result.hinweis).toContain(
      'Landtags-Dokumente gibt es in der Landesansicht heute nur für'
    );
  });

  it('meldet ungefragt keine Grenze, die das Land gar nicht hat', async () => {
    getLandBriefing.mockResolvedValue({
      ...landBriefing,
      land: 'steiermark',
      landesverband: null,
      landtag: null,
    });
    const result = await run({ land: 'steiermark' }).out;

    expect(result.hinweis ?? '').not.toContain('Landtag');
    expect(result.hinweis ?? '').not.toContain('Landesverbands-Feed');
  });
});

describe('briefing_lesen — Suche', () => {
  it('kombiniert Thema, Text, Land und Zeitraum in einer Abfrage und nennt Rang und Schlagwörter', async () => {
    const result = await run({ thema: 'klima', suche: 'Klimageld', zeitraum_tage: 7 }).out;

    expect(findArticles).toHaveBeenCalledWith({
      locale: 'de',
      topic: 'klima',
      query: 'Klimageld',
      sinceHours: 169,
      limit: 4,
    });
    expect(result.themen).toEqual(['1. Klima & Umwelt (9 Meldungen)']);
    expect(result.schlagwoerter).toEqual(['Klimageld']);
    expect(result.results?.map((r) => r.bereich)).toEqual(['meldungen']);
  });

  it('meldet einen leeren Treffer mit den Filtern und einem nächsten Schritt', async () => {
    findArticles.mockResolvedValue([]);
    const result = await run({ suche: 'Quantenpolitik' }).out;

    expect(result.resultCount).toBe(0);
    expect(result.hinweis).toContain('Suche „Quantenpolitik“');
    expect(result.hinweis).toContain('zeitraum_tage');
    expect(result.error).toBeUndefined();
  });

  it('unterscheidet einen Ausfall von „keine Treffer"', async () => {
    findArticles.mockRejectedValue(new Error('db down'));
    const result = await run({ suche: 'Klimageld' }).out;

    expect(result.fehlerArt).toBe('nicht_verfuegbar');
    expect(result.error).toContain('nicht lesbar');
  });
});

describe('briefing_lesen — Teilausfall und Grösse', () => {
  it('liefert, was da ist, und nennt den fehlenden Bereich', async () => {
    getKeywordArticles.mockRejectedValue(new Error('timeout'));
    const result = await run({}).out;

    expect(result.fehlerArt).toBe('teilweise');
    expect(result.error).toBeUndefined();
    expect(result.hinweis).toContain('Heute wichtig');
    expect(result.themen).toBeDefined();
  });

  it('bleibt mit Vorgabewerten und langen Anrissen unter der Standardkappe', async () => {
    const long = 'Lorem ipsum dolor sit amet, '.repeat(40);
    const many = (prefix: string) =>
      Array.from({ length: 4 }, (_, i) =>
        article(i, {
          url: `https://news.example/${prefix}-${i}`,
          title: `${prefix} ${'Titel '.repeat(12)}`,
          excerpt: long,
        })
      );
    getKeywordArticles.mockResolvedValue({ keywords: [], articles: many('wichtig') });
    searchArticlesByKeywords.mockResolvedValue(many('gruene'));
    const result = await run({}).out;

    expect(JSON.stringify(result).length).toBeLessThan(DEFAULT_MAX_RESULT_CHARS + 2_000);
  });
});
