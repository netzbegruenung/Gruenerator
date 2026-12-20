/**
 * `systemNotebookSources` gegen einen Qdrant-Fake (`fakeSystemCollection.ts`)
 * — kein Qdrant. Die Landesverbände teilen sich `landesverbaende_documents`;
 * daran hängt die Zugehörigkeitsregel.
 */
import { describe, expect, it, vi } from 'vitest';

import { type QdrantFilter } from '../../database/services/QdrantService/types.js';

import {
  fakeDoc,
  fakeSearchDoc,
  makeSystemDeps,
  VERIFIED_TEXT_INDEX,
  type FakePoint,
} from './__fixtures__/fakeSystemCollection.js';
import { grepSources } from './sourceGrep.js';
import {
  cachedChunkTextIndex,
  checkSystemSource,
  filterSystemSourceUrls,
  findSystemPassages,
  listSystemSources,
  loadSystemScanTexts,
  loadSystemTermMatches,
  outlineSystemSource,
  readSystemSourceText,
  resolveSystemCollection,
  SYSTEM_LIST_SCROLL_MAX,
  SYSTEM_SCAN_MAX_SOURCES,
  SYSTEM_TEXT_MATCH_MAX_POINTS,
  resolveSystemCategory,
  type SystemCollection,
} from './systemNotebookSources.js';

/** Der Fake nimmt den Filter als `unknown` entgegen; gesendet wird ein `QdrantFilter`. */
const filterOf = (call: readonly unknown[] | undefined): QdrantFilter => call?.[1] as QdrantFilter;

const DE_KEYS = ['deutschland', 'bundestagsfraktion', 'hamburg', 'berlin'];

function resolved(id: string, allowed: readonly string[] = DE_KEYS): SystemCollection {
  const r = resolveSystemCollection(id, allowed);
  if (!r || 'error' in r) throw new Error(`not resolved: ${JSON.stringify(r)}`);
  return r.collection;
}

const LV = 'landesverbaende_documents';
const HH_A = 'https://gruene-hamburg.de/a';
const HH_B = 'https://gruene-hamburg.de/b';
const BE_A = 'https://gruene.berlin/a';

function lvPoints(): FakePoint[] {
  return [
    ...fakeDoc(
      LV,
      HH_A,
      ['Hamburg Radverkehr.', 'Wärmepumpe im Quartier.'],
      {
        landesverband: 'HH',
        title: 'Radverkehr',
        published_at: '2025-03-01',
        primary_category: 'Beschluss',
        content_type: 'antrag',
      },
      { pages: [1, 2] }
    ),
    ...fakeDoc(LV, HH_B, ['Hafen und Klima.'], {
      landesverband: 'HH',
      title: 'Hafen',
      published_at: '2026-01-15',
      primary_category: 'Pressemitteilung',
    }),
    ...fakeDoc(LV, BE_A, ['Berlin Mietendeckel.'], {
      landesverband: 'BE',
      title: 'Mieten',
      published_at: '2026-05-01',
    }),
  ];
}

describe('resolveSystemCollection', () => {
  it('accepts a collection key, a system id and a notebook slug', () => {
    expect(resolved('deutschland')).toMatchObject({
      key: 'deutschland',
      systemId: 'grundsatz-system',
      qdrantCollection: 'grundsatz_documents',
    });
    expect(resolved('grundsatz-system').key).toBe('deutschland');
    expect(resolved('hamburg-notebook').key).toBe('hamburg');
  });

  it('returns null for ids that are no system collection', () => {
    expect(resolveSystemCollection('0b8e6a3c-1d2e-4f00-9abc-123456789abc', DE_KEYS)).toBeNull();
  });

  it('refuses a key outside the allowed (locale) set', () => {
    const r = resolveSystemCollection('oesterreich', DE_KEYS);
    expect(r).toEqual({
      error:
        'Das System-Notebook „oesterreich" steht hier nicht zur Verfügung — verfügbar sind: deutschland, bundestagsfraktion, hamburg, berlin.',
    });
    // Umgekehrt: eine AT-Menge kennt die deutschen Landesverbände nicht.
    expect(resolveSystemCollection('hamburg', ['oesterreich'])).toHaveProperty('error');
    expect(resolved('oesterreich', ['oesterreich']).qdrantCollection).toBe(
      'oesterreich_gruene_documents'
    );
  });

  it('asks for one key when a slug stands for several collections', () => {
    const r = resolveSystemCollection('gruenerator-notebook', DE_KEYS);
    expect(r).toEqual({
      error:
        'Dieses System-Notebook umfasst mehrere Sammlungen — gib notebookId als eine davon an: deutschland, bundestagsfraktion.',
    });
  });
});

describe('listSystemSources', () => {
  it('scrolls chunk-0 points under the default filter and sorts by date', async () => {
    const { deps, scrollPage } = makeSystemDeps(lvPoints());
    const out = await listSystemSources({ collection: resolved('hamburg') }, deps);
    expect(out.exhaustive).toBe(true);
    expect(out.total).toBe(2);
    expect(out.items.map((r) => r.id)).toEqual([HH_B, HH_A]);
    expect(out.items[0]).toMatchObject({
      title: 'Hafen',
      sourceUrl: HH_B,
      sourceType: 'Pressemitteilung',
      createdAt: '2026-01-15',
      words: null,
      pages: null,
    });
    const [collection, filter, opts] = scrollPage.mock.calls[0]!;
    expect(collection).toBe(LV);
    expect(filter).toEqual({
      must: [
        { key: 'chunk_index', match: { value: 0 } },
        { key: 'landesverband', match: { value: 'HH' } },
        { is_empty: { key: 'superseded_by' } },
      ],
    });
    // Nie den Volltext mitschleppen: 5000 Punkte × full_text wären Hunderte MB.
    expect(opts.payload).not.toContain('full_text');
    expect(opts.payload).not.toContain('chunk_text');
  });

  it('filters by category, title and date range, and sorts by name', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const c = resolved('hamburg');
    const byCat = await listSystemSources(
      { collection: c, filter: { category: 'beschluss' } },
      deps
    );
    expect(byCat.items.map((r) => r.id)).toEqual([HH_A]);
    const byTitle = await listSystemSources(
      { collection: c, filter: { titleContains: 'haf' } },
      deps
    );
    expect(byTitle.items.map((r) => r.id)).toEqual([HH_B]);
    const byDate = await listSystemSources(
      { collection: c, filter: { dateFrom: '2026-01-01', dateTo: '2026-12-31' } },
      deps
    );
    expect(byDate.items.map((r) => r.id)).toEqual([HH_B]);
    const byName = await listSystemSources({ collection: c, sortBy: 'name' }, deps);
    expect(byName.items.map((r) => r.title)).toEqual(['Hafen', 'Radverkehr']);
  });

  it('counts the categories of the whole collection, not only the filtered page', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const out = await listSystemSources(
      { collection: resolved('hamburg'), filter: { titleContains: 'Hafen' } },
      deps
    );
    expect(out.items.map((r) => r.id)).toEqual([HH_B]);
    expect(out.categories).toEqual({ Beschluss: 1, Pressemitteilung: 1 });
  });

  // #3716: content_type stand hinter primary_category — filter.category traf ihn, aber
  // list nannte ihn nie, das Modell musste raten.
  it('names the content_type values primary_category hides, and filters by them', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const c = resolved('hamburg');
    const out = await listSystemSources({ collection: c }, deps);
    expect(out.documentTypes).toEqual({ antrag: 1 });
    const byType = await listSystemSources({ collection: c, filter: { category: 'Antrag' } }, deps);
    expect(byType.items.map((r) => r.id)).toEqual([HH_A]);
  });

  it('resolves guessed category labels to the stored value', async () => {
    const { deps } = makeSystemDeps([
      ...fakeDoc(LV, 'https://gruene-hamburg.de/p', ['Presse.'], {
        landesverband: 'HH',
        primary_category: 'presse',
      }),
      ...fakeDoc(LV, 'https://gruene-hamburg.de/w', ['Frage.'], {
        landesverband: 'HH',
        primary_category: 'wahlpruefstein',
        content_type: 'beschluss',
      }),
    ]);
    const c = resolved('hamburg');
    const used = async (category: string) =>
      (await resolveSystemCategory({ collection: c, category }, deps)).used;
    expect(await used('presse')).toBe('presse');
    expect(await used('pressemitteilung')).toBe('presse');
    expect(await used('Pressemitteilungen')).toBe('presse');
    expect(await used('Wahlprüfsteine')).toBe('wahlpruefstein');
    expect(await used('Beschlüsse')).toBe('beschluss');
    expect(await used('Antrag')).toBeNull();
    expect(await used('pr')).toBeNull();
  });

  it('leaves documentTypes out when no source carries a content_type', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const out = await listSystemSources({ collection: resolved('berlin') }, deps);
    expect(out.documentTypes).toBeNull();
  });

  it(`never scrolls more than ${SYSTEM_LIST_SCROLL_MAX} points and flags exhaustive:false`, async () => {
    const { deps, scrollPage } = makeSystemDeps([], { endless: true });
    const out = await listSystemSources({ collection: resolved('deutschland'), limit: 5 }, deps);
    expect(out.exhaustive).toBe(false);
    expect(out.total).toBe(SYSTEM_LIST_SCROLL_MAX);
    const scrolled = scrollPage.mock.calls.reduce((s, c) => s + c[2].limit, 0);
    expect(scrolled).toBe(SYSTEM_LIST_SCROLL_MAX);
    expect(out.items).toHaveLength(5);
  });
});

describe('readSystemSourceText', () => {
  it('reads full_text from chunk 0 and maps chunks with page numbers', async () => {
    const points = fakeDoc(
      'grundsatz_documents',
      'https://gruene.de/gsp',
      ['Präambel.', 'Klima.'],
      { title: 'Grundsatzprogramm' },
      { fullText: 'Präambel.\nKlima.', pages: [1, 2] }
    );
    const { deps } = makeSystemDeps(points);
    const out = await readSystemSourceText(
      { collection: resolved('deutschland'), sourceUrl: 'https://gruene.de/gsp' },
      deps
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.origin).toBe('full_text');
    expect(out.title).toBe('Grundsatzprogramm');
    expect(out.text).toBe('Präambel.\nKlima.');
    expect(out.chunkMap).toEqual([
      { index: 0, charStart: 0, charEnd: 9, pageNumber: 1 },
      { index: 1, charStart: 10, charEnd: 16, pageNumber: 2 },
    ]);
  });

  it('joins the chunks when there is no full_text', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const out = await readSystemSourceText(
      { collection: resolved('hamburg'), sourceUrl: HH_A },
      deps
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.origin).toBe('chunks');
    expect(out.text).toBe('Hamburg Radverkehr.\n\nWärmepumpe im Quartier.');
    expect(out.chunkMap[1]).toEqual({ index: 1, charStart: 21, charEnd: 44, pageNumber: 2 });
  });

  it('prefers the paged chunks over a fallback text capped at 500 chunks', async () => {
    const url = 'https://gruene.de/lang';
    const texts = Array.from({ length: 600 }, (_, i) => `Absatz ${i}.`);
    const { deps, getSystemDocumentFullTextByUrl } = makeSystemDeps(
      fakeDoc('grundsatz_documents', url, texts, { title: 'Lang' })
    );
    // Schritt 2 von getSystemDocumentFullTextByUrl: ein Scroll, limit 500, nicht geblättert.
    getSystemDocumentFullTextByUrl.mockResolvedValueOnce({
      success: true,
      fullText: texts.slice(0, 500).join('\n\n'),
      chunkCount: 500,
      title: 'Lang',
    });
    const out = await readSystemSourceText(
      { collection: resolved('deutschland'), sourceUrl: url },
      deps
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.origin).toBe('chunks');
    expect(out.text).toBe(texts.join('\n\n'));
    expect(out.chunkMap).toHaveLength(600);
  });

  it('refuses a URL from another collection before reading its chunks', async () => {
    const { deps, getDocumentChunks, getSystemDocumentFullTextByUrl } = makeSystemDeps(lvPoints());
    // Berlin liegt in derselben Qdrant-Sammlung — nur der Standardfilter trennt.
    const out = await readSystemSourceText(
      { collection: resolved('hamburg'), sourceUrl: BE_A },
      deps
    );
    expect(out).toEqual({
      error:
        'Quelle nicht in diesem System-Notebook — die sourceId ist die URL aus list (Feld ref).',
    });
    expect(getSystemDocumentFullTextByUrl).toHaveBeenCalledWith(LV, BE_A, {
      must: [
        { key: 'landesverband', match: { value: 'HH' } },
        { is_empty: { key: 'superseded_by' } },
      ],
    });
    expect(getDocumentChunks).not.toHaveBeenCalled();
  });

  it('refuses a sourceId that is not a URL', async () => {
    const { deps, getSystemDocumentFullTextByUrl } = makeSystemDeps(lvPoints());
    const out = await readSystemSourceText(
      { collection: resolved('hamburg'), sourceUrl: 'd1' },
      deps
    );
    expect(out).toHaveProperty('error');
    expect(getSystemDocumentFullTextByUrl).not.toHaveBeenCalled();
  });

  it('throws when Qdrant fails — a failure is not "not in this notebook"', async () => {
    const { deps, getSystemDocumentFullTextByUrl } = makeSystemDeps(lvPoints());
    getSystemDocumentFullTextByUrl.mockResolvedValueOnce({
      success: false,
      fullText: '',
      chunkCount: 0,
      error: 'Qdrant not available',
    });
    await expect(
      readSystemSourceText({ collection: resolved('hamburg'), sourceUrl: HH_A }, deps)
    ).rejects.toThrow(/Qdrant not available/);
  });
});

describe('outlineSystemSource', () => {
  const chunk = (index: number, pageNumber: number | null, over = {}) => ({
    index,
    text: 'x'.repeat(10),
    tokens: 1,
    pageNumber,
    ...over,
  });

  it('uses sections when the chunks carry them', () => {
    const out = outlineSystemSource([
      chunk(0, 1, { sectionIndex: 0, headingPath: ['A'], heading: 'A' }),
      chunk(1, 2, { sectionIndex: 1, headingPath: ['B'], heading: 'B' }),
    ]);
    expect(out.map((e) => e.heading)).toEqual(['A', 'B']);
  });

  it('falls back to page groups', () => {
    const out = outlineSystemSource([chunk(0, 1), chunk(1, 1), chunk(2, 2)]);
    expect(out).toEqual([
      expect.objectContaining({ heading: 'Seite 1', chunkFrom: 0, chunkTo: 1, pageFrom: 1 }),
      expect.objectContaining({ heading: 'Seite 2', chunkFrom: 2, chunkTo: 2, pageFrom: 2 }),
    ]);
  });

  it('is empty without sections and pages', () => {
    expect(outlineSystemSource([chunk(0, null), chunk(1, null)])).toEqual([]);
  });
});

describe('findSystemPassages', () => {
  it('searches the collection with its default filter and scopes to one URL', async () => {
    const { deps, search } = makeSystemDeps([], {
      searchResults: [
        fakeSearchDoc(HH_A, 'Radverkehr', 0.8, [
          {
            chunk_index: 1,
            text: 'Wärmepumpe im Quartier.',
            page_number: 2,
            char_start: 20,
            char_end: 43,
          },
        ]),
      ],
    });
    const out = await findSystemPassages(
      {
        collection: resolved('hamburg'),
        query: 'Wärmepumpe',
        sourceUrl: HH_A,
        mode: 'hybrid',
        limit: 5,
        rerank: false,
      },
      deps
    );
    expect(out.passages).toEqual([
      {
        sourceId: HH_A,
        title: 'Radverkehr',
        chunkIndex: 1,
        pageNumber: 2,
        charStart: 20,
        charEnd: 43,
        score: 0.8,
        hasTerm: false,
        text: 'Wärmepumpe im Quartier.',
      },
    ]);
    const call = (search.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(call.userId).toBeUndefined();
    expect(call.options.searchCollection).toBe(LV);
    expect(call.options.mode).toBe('hybrid');
    expect(call.options.additionalFilter).toEqual({
      must: [
        { key: 'source_url', match: { value: HH_A } },
        { key: 'landesverband', match: { value: 'HH' } },
        { is_empty: { key: 'superseded_by' } },
      ],
    });
  });

  it('ordnet Passagen nach ihrem eigenen Wert und streut über Quellen', async () => {
    // Live 18.12.2026: alle zehn Passagen trugen 0,822 (den Wert des Dokuments),
    // neun davon waren Nachbarabschnitte ohne den gesuchten Begriff.
    const HH_B = 'https://gruene-hamburg.de/b';
    const { deps } = makeSystemDeps([], {
      searchResults: [
        fakeSearchDoc(HH_A, 'Programm', 0.82, [
          { chunk_index: 3, text: 'Mobilität allgemein.', similarity: 0.55 },
          {
            chunk_index: 4,
            text: 'Tempolimit 130 auf Autobahnen.',
            similarity: 0.91,
            has_term: true,
          },
          { chunk_index: 5, text: 'Bahnausbau.', similarity: 0.6 },
          { chunk_index: 6, text: 'Radwege.', similarity: 0.58 },
        ]),
        fakeSearchDoc(HH_B, 'Beschluss', 0.5, [
          { chunk_index: 0, text: 'Tempolimit jetzt.', similarity: 0.52 },
        ]),
      ],
    });
    const out = await findSystemPassages(
      {
        collection: resolved('hamburg'),
        query: 'Tempolimit',
        mode: 'hybrid',
        limit: 4,
        rerank: false,
      },
      deps
    );
    expect(out.passages[0]).toMatchObject({ chunkIndex: 4, score: 0.91, hasTerm: true });
    expect(new Set(out.passages.map((p) => p.score)).size).toBeGreaterThan(1);
    // Höchstens drei aus Programm, dann kommt der Beschluss trotz schwächerem Wert dran.
    expect(out.passages.map((p) => p.sourceId)).toContain(HH_B);
  });

  it('searches the whole collection without a URL', async () => {
    const { deps, search } = makeSystemDeps([]);
    await findSystemPassages(
      {
        collection: resolved('deutschland'),
        query: 'Klima',
        mode: 'text',
        limit: 5,
        rerank: false,
      },
      deps
    );
    const call = (search.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(call.options.searchCollection).toBe('grundsatz_documents');
    expect(call.options.mode).toBe('text');
    expect(call.options.additionalFilter).toBeUndefined();
  });

  it('throws when the search fails', async () => {
    const { deps } = makeSystemDeps([], { searchError: 'embed down' });
    await expect(
      findSystemPassages(
        {
          collection: resolved('deutschland'),
          query: 'Klima',
          mode: 'hybrid',
          limit: 5,
          rerank: false,
        },
        deps
      )
    ).rejects.toThrow(/embed down/);
  });
});

describe('loadSystemScanTexts', () => {
  it('reads every source of a small collection', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const out = await loadSystemScanTexts({ collection: resolved('hamburg') }, deps);
    if ('error' in out) throw new Error(out.error);
    expect(out.exhaustive).toBe(true);
    expect(out.sources.map((s) => s.sourceId).sort()).toEqual([HH_A, HH_B]);
  });

  it('reads a single URL and refuses one from another collection', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const one = await loadSystemScanTexts(
      { collection: resolved('hamburg'), sourceUrl: HH_A },
      deps
    );
    if ('error' in one) throw new Error(one.error);
    expect(one.sources).toHaveLength(1);
    const other = await loadSystemScanTexts(
      { collection: resolved('hamburg'), sourceUrl: BE_A },
      deps
    );
    expect(other).toHaveProperty('error');
  });

  it('stops at the char budget and says so', async () => {
    const { deps } = makeSystemDeps(lvPoints());
    const out = await loadSystemScanTexts(
      { collection: resolved('hamburg'), charBudget: 10 },
      deps
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.exhaustive).toBe(false);
    expect(out.incompleteReason).toBe('Notebook zu groß');
  });

  it(`reads only prefilter candidates beyond ${SYSTEM_SCAN_MAX_SOURCES} sources`, async () => {
    const points: FakePoint[] = [];
    for (let i = 0; i <= SYSTEM_SCAN_MAX_SOURCES; i++) {
      points.push(...fakeDoc('grundsatz_documents', `https://gruene.de/${i}`, [`Text ${i}.`]));
    }
    const { deps, search, getSystemDocumentFullTextByUrl } = makeSystemDeps(points, {
      searchResults: [
        fakeSearchDoc('https://gruene.de/7', 'Sieben', 0.5, [{ chunk_index: 0, text: 'Text 7.' }]),
      ],
    });
    const out = await loadSystemScanTexts(
      { collection: resolved('deutschland'), prefilterQuery: 'Text 7' },
      deps
    );
    if ('error' in out) throw new Error(out.error);
    expect(out.exhaustive).toBe(false);
    expect(out.sources.map((s) => s.sourceId)).toEqual(['https://gruene.de/7']);
    expect(getSystemDocumentFullTextByUrl).toHaveBeenCalledTimes(1);
    const call = (search.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(call.options.mode).toBe('text');
  });

  it(`caps at ${SYSTEM_SCAN_MAX_SOURCES} sources without a prefilter query`, async () => {
    const points: FakePoint[] = [];
    for (let i = 0; i <= SYSTEM_SCAN_MAX_SOURCES; i++) {
      points.push(...fakeDoc('grundsatz_documents', `https://gruene.de/${i}`, [`Text ${i}.`]));
    }
    const { deps } = makeSystemDeps(points);
    const out = await loadSystemScanTexts({ collection: resolved('deutschland') }, deps);
    if ('error' in out) throw new Error(out.error);
    expect(out.exhaustive).toBe(false);
    expect(out.sources).toHaveLength(SYSTEM_SCAN_MAX_SOURCES);
  });
});

describe('undated sources under a date filter', () => {
  const undated = (): FakePoint[] => [
    ...lvPoints(),
    ...fakeDoc(LV, 'https://gruene-hamburg.de/ohne-datum', ['Ohne Datum.'], {
      landesverband: 'HH',
      title: 'Ohne Datum',
      primary_category: 'Beschluss',
    }),
  ];

  it('counts the sources a date range leaves out because they have no date', async () => {
    const { deps } = makeSystemDeps(undated());
    const c = resolved('hamburg');
    const filter = { dateFrom: '2025-01-01' };
    const listed = await listSystemSources({ collection: c, filter }, deps);
    expect(listed.total).toBe(2);
    expect(listed.undatedExcluded).toBe(1);
    const urls = await filterSystemSourceUrls({ collection: c, filter }, deps);
    expect(urls.undatedExcluded).toBe(1);
    const scan = await loadSystemScanTexts({ collection: c, filter }, deps);
    if ('error' in scan) throw new Error(scan.error);
    expect(scan.undatedExcluded).toBe(1);
  });

  it('counts only undated sources the other filter fields would have kept, and 0 without dates', async () => {
    const { deps } = makeSystemDeps(undated());
    const c = resolved('hamburg');
    const other = await listSystemSources(
      { collection: c, filter: { dateTo: '2030-01-01', category: 'Pressemitteilung' } },
      deps
    );
    expect(other.undatedExcluded).toBe(0);
    const noDate = await listSystemSources(
      { collection: c, filter: { category: 'beschluss' } },
      deps
    );
    expect(noDate.total).toBe(2);
    expect(noDate.undatedExcluded).toBe(0);
  });
});

describe('cachedChunkTextIndex', () => {
  it('asks Qdrant once per collection and does not keep a failure', async () => {
    let fail = true;
    const fetchSchema = vi.fn(async (c: string) => {
      if (fail) throw new Error('down');
      return { chunk_text: { data_type: 'text', params: { ...VERIFIED_TEXT_INDEX } }, c };
    });
    const lookup = cachedChunkTextIndex(fetchSchema);
    expect(await lookup('a')).toBeNull();
    fail = false;
    expect(await lookup('a')).toEqual(VERIFIED_TEXT_INDEX);
    expect(await lookup('a')).toEqual(VERIFIED_TEXT_INDEX);
    expect(await lookup('b')).toEqual(VERIFIED_TEXT_INDEX);
    expect(fetchSchema).toHaveBeenCalledTimes(3);
  });

  it('is null without a chunk_text text index', async () => {
    const lookup = cachedChunkTextIndex(async () => ({ chunk_text: { data_type: 'keyword' } }));
    expect(await lookup('a')).toBeNull();
  });
});

describe('loadSystemTermMatches', () => {
  const count = (
    load: { sources: Parameters<typeof grepSources>[0]; accept: (m: string) => boolean },
    phrase: string
  ) => grepSources(load.sources, phrase, { accept: load.accept });

  function many(n: number, withTerm: number[]): FakePoint[] {
    const points: FakePoint[] = [];
    for (let i = 0; i < n; i++) {
      const text = withTerm.includes(i) ? `Mehr Klimaschutz für ${i}.` : `Text ${i}.`;
      points.push(...fakeDoc('grundsatz_documents', `https://gruene.de/${i}`, [text]));
    }
    return points;
  }

  it(`counts over the chunk_text index beyond ${SYSTEM_SCAN_MAX_SOURCES} sources, exhaustively`, async () => {
    const { deps, scrollPage, getSystemDocumentFullTextByUrl } = makeSystemDeps(
      many(SYSTEM_SCAN_MAX_SOURCES + 50, [3, 120, 240])
    );
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Klimaschutz' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(out.exhaustive).toBe(true);
    expect(out.sources.map((s) => s.sourceId).sort()).toEqual([
      'https://gruene.de/120',
      'https://gruene.de/240',
      'https://gruene.de/3',
    ]);
    expect(count(out, 'Klimaschutz').totalHits).toBe(3);
    expect(getSystemDocumentFullTextByUrl).not.toHaveBeenCalled();
    const [, , opts] = scrollPage.mock.calls[0]!;
    const filter = filterOf(scrollPage.mock.calls[0]);
    expect(filter.must).toContainEqual({
      should: [{ key: 'chunk_text', match: { text: 'klimaschutz' } }],
    });
    expect(opts.payload).toContain('chunk_text');
  });

  it('keeps the default filter and the URL scope', async () => {
    const { deps, scrollPage } = makeSystemDeps(lvPoints());
    const out = await loadSystemTermMatches(
      { collection: resolved('hamburg'), phrase: 'Klima', sourceUrls: [HH_B] },
      deps
    );
    expect(out?.sources.map((s) => s.sourceId)).toEqual([HH_B]);
    const filter = filterOf(scrollPage.mock.calls[0]);
    expect(filter.must).toContainEqual({ key: 'landesverband', match: { value: 'HH' } });
    expect(filter.must).toContainEqual({ key: 'source_url', match: { any: [HH_B] } });
  });

  it('counts a hit in the overlap of two chunks once', async () => {
    const shared = 'Klimaschutz ist Aufgabe aller Ressorts.';
    const { deps } = makeSystemDeps(
      fakeDoc('grundsatz_documents', 'https://gruene.de/o', [
        `Vorwort. ${shared}`,
        `${shared} Danach Klimaschutz im Verkehr.`,
      ])
    );
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Klimaschutz' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(out.sources[0]!.text).toBe(`Vorwort. ${shared} Danach Klimaschutz im Verkehr.`);
    expect(count(out, 'Klimaschutz').totalHits).toBe(2);
  });

  it('uses char_start/char_end for the overlap where the chunks carry them', async () => {
    const url = 'https://gruene.de/offsets';
    const point = (i: number, text: string, start: number) => ({
      qdrantCollection: 'grundsatz_documents',
      payload: {
        source_url: url,
        title: 'Offsets',
        chunk_index: i,
        chunk_text: text,
        char_start: start,
        char_end: start + text.length,
      },
    });
    // 6 Zeichen Überlappung laut Offsets — zu kurz für den Textvergleich.
    const { deps } = makeSystemDeps([point(0, 'Vorn Radweg', 0), point(1, 'Radweg hinten', 5)]);
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Radweg' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(out.sources[0]!.text).toBe('Vorn Radweg hinten');
    expect(count(out, 'Radweg').totalHits).toBe(1);
  });

  it('finds decomposed (NFD) umlauts and text written without them', async () => {
    const { deps } = makeSystemDeps([
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/nfd', ['Die Wa\u0308rmepumpe.']),
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/ascii', ['Die Warmepumpe.']),
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/nfc', ['Die Wärmepumpe.']),
    ]);
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Wärmepumpe' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(count(out, 'Wärmepumpe').totalHits).toBe(3);
  });

  it('does not count an accent the phrase does not carry — the index cannot find it', async () => {
    const { deps } = makeSystemDeps([
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/a', ['Orbán und Orban.']),
    ]);
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Orban' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(count(out, 'Orban').totalHits).toBe(1);
  });

  it('finds CO₂ for CO2 and CO2 for CO₂', async () => {
    const { deps } = makeSystemDeps([
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/sub', ['Weniger CO₂ ausstoßen.']),
      ...fakeDoc('grundsatz_documents', 'https://gruene.de/plain', ['Weniger CO2 ausstoßen.']),
    ]);
    for (const phrase of ['CO2', 'CO₂']) {
      const out = await loadSystemTermMatches(
        { collection: resolved('deutschland'), phrase },
        deps
      );
      if (!out) throw new Error('no index path');
      expect(count(out, phrase).totalHits, phrase).toBe(2);
    }
  });

  it('matches every word of a phrase, in order, once', async () => {
    const { deps, scrollPage } = makeSystemDeps(
      fakeDoc('grundsatz_documents', 'https://gruene.de/p', [
        'Der soziale Wohnungsbau. Wohnungsbau, sozial und soziale.',
      ])
    );
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'soziale  Wohnungsbau' },
      deps
    );
    if (!out) throw new Error('no index path');
    expect(count(out, 'soziale Wohnungsbau').totalHits).toBe(1);
    const filter = filterOf(scrollPage.mock.calls[0]);
    expect(filter.must).toContainEqual({
      should: [{ key: 'chunk_text', match: { text: 'wohnungsbau' } }],
    });
  });

  it('gives up (null) when the collection has no chunk_text index, or another one', async () => {
    for (const textIndex of [null, { ...VERIFIED_TEXT_INDEX, tokenizer: 'multilingual' }]) {
      const { deps, scrollPage } = makeSystemDeps(lvPoints(), { textIndex });
      expect(
        await loadSystemTermMatches({ collection: resolved('hamburg'), phrase: 'Klima' }, deps)
      ).toBeNull();
      expect(scrollPage).not.toHaveBeenCalled();
    }
  });

  it('gives up (null) when no word of the phrase is long enough for the index', async () => {
    const { deps, scrollPage } = makeSystemDeps(lvPoints());
    expect(
      await loadSystemTermMatches({ collection: resolved('hamburg'), phrase: 'a b' }, deps)
    ).toBeNull();
    expect(scrollPage).not.toHaveBeenCalled();
  });

  it(`stops after ${SYSTEM_TEXT_MATCH_MAX_POINTS} points and says so`, async () => {
    const { deps, scrollPage } = makeSystemDeps([], { endless: true });
    const out = await loadSystemTermMatches(
      { collection: resolved('deutschland'), phrase: 'Klimaschutz' },
      deps
    );
    expect(out?.exhaustive).toBe(false);
    expect(out?.incompleteReason).toMatch(/Abschnitte/);
    const scrolled = scrollPage.mock.calls.reduce((s, c) => s + c[2].limit, 0);
    expect(scrolled).toBe(SYSTEM_TEXT_MATCH_MAX_POINTS);
  });
});

describe('checkSystemSource', () => {
  it('accepts a URL of this collection and refuses one of another', async () => {
    const { deps, scrollPage } = makeSystemDeps(lvPoints());
    const hh = resolved('hamburg');
    expect(await checkSystemSource({ collection: hh, sourceUrl: HH_A }, deps)).toBeNull();
    expect(await checkSystemSource({ collection: hh, sourceUrl: BE_A }, deps)).toHaveProperty(
      'error'
    );
    expect(scrollPage.mock.calls[1]![1]).toEqual({
      must: [
        { key: 'source_url', match: { value: BE_A } },
        { key: 'chunk_index', match: { value: 0 } },
        { key: 'landesverband', match: { value: 'HH' } },
        { is_empty: { key: 'superseded_by' } },
      ],
    });
  });
});
