import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { makeOpenLegalDataTool } from './openLegalDataTool.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

// ── Mock des API-Clients ───────────────────────────────────────────────────

const mocks = vi.hoisted(() => ({
  searchCases: vi.fn(),
  searchLaws: vi.fn(),
  getCase: vi.fn(),
  getLaw: vi.fn(),
  validateCitation: vi.fn(),
  searchCourts: vi.fn(),
  listLawBooks: vi.fn(),
  getCaseReferences: vi.fn(),
  getLawReferences: vi.fn(),
  getCitingCases: vi.fn(),
  getCitingCasesForLaw: vi.fn(),
  noteIfNoKey: vi.fn(),
}));

const {
  searchCases,
  searchLaws,
  getCase,
  getLaw,
  validateCitation,
  searchCourts,
  listLawBooks,
  getCaseReferences,
  getLawReferences,
  getCitingCases,
  getCitingCasesForLaw,
  noteIfNoKey,
} = mocks;

vi.mock('../../../services/openlegaldata/index.js', () => mocks);

// ── Helpers ────────────────────────────────────────────────────────────────

const state = (locale: string): ChatGraphState =>
  ({
    intent: 'agentic',
    userLocale: locale,
    lastUserTextNoMentions: 'test',
  }) as unknown as ChatGraphState;

function exec(tool: unknown, input: unknown) {
  return (tool as { execute: (i: unknown, o: { toolCallId: string }) => Promise<unknown> }).execute(
    input,
    { toolCallId: 'c1' }
  );
}

const caseSearchResult = {
  count: 2,
  next: null,
  previous: null,
  results: [
    {
      id: 123,
      slug: 'bGH-vi-zr-123-22',
      court: { id: 1, name: 'Bundesgerichtshof', slug: 'bgh', city: null, state: null, jurisdiction: 'ordentlich', level_of_appeal: 'bundesgerichtshof' },
      file_number: 'VI ZR 123/22',
      date: '2023-05-15',
      type: 'Urteil',
      ecli: 'ECLI:DE:BGH:2023:123',
      snippet: 'Schadensersatz bei Datenschutzverstoss …',
      highlights: ['<mark>Schadensersatz</mark> bei Datenschutzverstoss'],
    },
    {
      id: 456,
      slug: 'bGH-vi-zr-456-21',
      court: { id: 1, name: 'Bundesgerichtshof', slug: 'bgh', city: null, state: null, jurisdiction: 'ordentlich', level_of_appeal: 'bundesgerichtshof' },
      file_number: 'VI ZR 456/21',
      date: '2022-01-10',
      type: 'Urteil',
      ecli: 'ECLI:DE:BGH:2022:456',
      snippet: 'Bereicherungsanspruch …',
    },
  ],
};

const lawSearchResult = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      id: 789,
      book: 10,
      book_code: 'BGB',
      book_slug: 'bgb',
      title: 'Schadensersatzpflicht',
      slug: '823',
      section: '§ 823',
      snippet: 'Wer vorsätzlich oder fahrlässig das Leben … verletzt …',
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  searchCases.mockResolvedValue(caseSearchResult);
  searchLaws.mockResolvedValue(lawSearchResult);
  getCase.mockResolvedValue({
    id: 123,
    slug: 'bgh-vi-zr-123-22',
    court: { id: 1, name: 'Bundesgerichtshof', slug: 'bgh', city: null, state: null, jurisdiction: 'ordentlich', level_of_appeal: 'bundesgerichtshof' },
    file_number: 'VI ZR 123/22',
    date: '2023-05-15',
    created_date: '2023-05-16T00:00:00Z',
    updated_date: '2023-05-16T00:00:00Z',
    type: 'Urteil',
    ecli: 'ECLI:DE:BGH:2023:123',
    review_status: 'accepted',
    content: '<p>Volltext des Urteils …</p>',
  });
  getLaw.mockResolvedValue({
    id: 789,
    book: 10,
    book_code: 'BGB',
    book_slug: 'bgb',
    title: 'Schadensersatzpflicht',
    content: '<p>§ 823 BGB: Wer vorsätzlich …</p>',
    slug: '823',
    created_date: '2020-01-01T00:00:00Z',
    updated_date: '2024-01-01T00:00:00Z',
    section: '§ 823',
    amtabk: null,
    kurzue: null,
    dokonr: null,
    order: 823,
    review_status: 'accepted',
  });
  validateCitation.mockResolvedValue({
    found: true,
    type: 'law_reference',
    citation_type: 'law_reference',
    matches: [{ book_code: 'BGB', section: '823', law_id: 789 }],
    message: 'Gefunden: § 823 BGB',
  });
  searchCourts.mockResolvedValue({
    count: 1,
    next: null,
    previous: null,
    results: [
      {
        id: 1,
        name: 'Bundesgerichtshof',
        court_type: 'BGH',
        city: null,
        state: 1,
        code: 'BGH',
        slug: 'bgh',
        description: null,
        homepage: 'https://www.bundesgerichtshof.de',
        jurisdiction: 'ordentlich',
        level_of_appeal: 'bundesgerichtshof',
        aliases: null,
        review_status: 'accepted',
      },
    ],
  });
  listLawBooks.mockResolvedValue({
    count: 2,
    next: null,
    previous: null,
    results: [
      { id: 10, code: 'BGB', slug: 'bgb', title: 'Bürgerliches Gesetzbuch', revision_date: '2024-01-01', latest: true, order: 1, review_status: 'accepted' },
      { id: 20, code: 'StGB', slug: 'stgb', title: 'Strafgesetzbuch', revision_date: '2024-01-01', latest: true, order: 2, review_status: 'accepted' },
    ],
  });
  getCaseReferences.mockResolvedValue({
    case_id: 123,
    case_file_number: 'VI ZR 123/22',
    total_law_references: 3,
    total_case_references: 1,
    law_references: [{ law_id: 789, law_section: '§ 823 BGB' }],
    case_references: [],
    references_extracted_at: '2023-05-16T00:00:00Z',
    note: 'Extrahiert',
  });
  getLawReferences.mockResolvedValue({
    law_id: 789,
    law_section: '§ 823 BGB',
    total_law_references: 5,
    total_case_references: 0,
    law_references: [],
    case_references: [],
    references_extracted_at: null,
    note: 'Extrahiert',
  });
  getCitingCases.mockResolvedValue([caseSearchResult.results[0]]);
  getCitingCasesForLaw.mockResolvedValue([caseSearchResult.results[0]]);
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('makeOpenLegalDataTool', () => {
  it('montiert entscheidungen_suchen und registriert Quellen', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'entscheidungen_suchen', query: 'Schadensersatz Datenschutz' })) as {
      resultCount: number;
      sources: string;
      gesamt?: number;
    };
    expect(res.resultCount).toBe(2);
    expect(res.sources).toContain('[1]');
    expect(searchCases).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Schadensersatz Datenschutz', order_by: 'relevance' })
    );
  });

  it('montiert gesetze_suchen mit book_code-Filter', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'gesetze_suchen', query: 'Schadensersatz', book_code: 'BGB' })) as {
      resultCount: number;
      sources: string;
    };
    expect(res.resultCount).toBe(1);
    expect(res.sources).toContain('§ 823 BGB');
    expect(searchLaws).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Schadensersatz', book_code: 'BGB' })
    );
  });

  it('montiert entscheidung_lesen mit Volltext', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'entscheidung_lesen', id: 123 })) as { resultCount: number; sources: string };
    expect(res.resultCount).toBe(1);
    expect(res.sources).toContain('Volltext des Urteils');
    expect(getCase).toHaveBeenCalledWith(123);
  });

  it('montiert gesetz_lesen mit Volltext', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'gesetz_lesen', id: 789 })) as { resultCount: number; sources: string };
    expect(res.resultCount).toBe(1);
    expect(res.sources).toContain('§ 823 BGB');
    expect(getLaw).toHaveBeenCalledWith(789);
  });

  it('montiert zitierstring_pruefen und gibt Validierung zurück', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'zitierstring_pruefen', zitierstring: '§ 823 BGB' })) as {
      resultCount: number;
      validierung: { found: boolean; citation_type?: string };
      hinweis: string;
    };
    expect(res.resultCount).toBe(1);
    expect(res.validierung.found).toBe(true);
    expect(res.hinweis).toContain('§ 823 BGB');
    expect(validateCitation).toHaveBeenCalledWith('§ 823 BGB', 'auto');
  });

  it('montiert gerichte_suchen', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'gerichte_suchen', gerichts_suche: 'Bundesgerichtshof' })) as {
      resultCount: number;
      sources: string;
    };
    expect(res.resultCount).toBe(1);
    expect(res.sources).toContain('Bundesgerichtshof');
    expect(searchCourts).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'Bundesgerichtshof' })
    );
  });

  it('montiert gesetzbuecher (Liste aller Bücher)', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'gesetzbuecher' })) as { resultCount: number; sources: string };
    expect(res.resultCount).toBe(2);
    expect(res.sources).toContain('BGB');
    expect(res.sources).toContain('StGB');
  });

  it('montiert referenzen für eine Entscheidung', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'referenzen', id: 123, typ: 'case' })) as {
      resultCount: number;
      referenzen: { total_law_references: number };
    };
    expect(res.resultCount).toBe(1);
    expect(res.referenzen.total_law_references).toBe(3);
    expect(getCaseReferences).toHaveBeenCalledWith(123);
  });

  it('montiert referenzen für ein Gesetz', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'referenzen', id: 789, typ: 'law' })) as {
      resultCount: number;
      referenzen: { law_section: string };
    };
    expect(res.resultCount).toBe(1);
    expect(res.referenzen.law_section).toBe('§ 823 BGB');
    expect(getLawReferences).toHaveBeenCalledWith(789);
  });

  it('montiert zitierende_entscheidungen für ein Gesetz', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'zitierende_entscheidungen', id: 789, typ: 'law' })) as {
      resultCount: number;
    };
    expect(res.resultCount).toBe(1);
    expect(getCitingCasesForLaw).toHaveBeenCalledWith(789);
  });

  it('lehnt de-AT mit klarem Fehler ab', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-AT'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'entscheidungen_suchen', query: 'test' })) as { error: string };
    expect(res.error).toContain('deutsches Recht');
    expect(searchCases).not.toHaveBeenCalled();
  });

  it('gibt bei fehlendem query einen ungueltige_eingabe-Fehler zurück', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const res = (await exec(t, { aktion: 'entscheidungen_suchen' })) as { error: string; fehlerArt: string };
    expect(res.fehlerArt).toBe('ungueltige_eingabe');
    expect(searchCases).not.toHaveBeenCalled();
  });

  it('gibt bei HTTP 404 einen nicht_gefunden-Fehler zurück', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    const err = new Error('OpenLegalData API 404 Not Found') as Error & { status: number };
    err.status = 404;
    getCase.mockRejectedValue(err);
    const res = (await exec(t, { aktion: 'entscheidung_lesen', id: 99999 })) as { fehlerArt: string };
    expect(res.fehlerArt).toBe('nicht_gefunden');
  });

  it('gibt bei API-Ausfall einen anbieter_ausfall-Fehler zurück', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    searchCases.mockRejectedValue(new Error('fetch failed: ECONNREFUSED'));
    const res = (await exec(t, { aktion: 'entscheidungen_suchen', query: 'test' })) as { fehlerArt: string };
    expect(res.fehlerArt).toBe('anbieter_ausfall');
  });

  it('gibt bei leerem Suchergebnis einen hinweis zurück', async () => {
    const registry = createSourceRegistry();
    const t = makeOpenLegalDataTool({ state: state('de-DE'), sourceRegistry: registry });
    searchCases.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
    const res = (await exec(t, { aktion: 'entscheidungen_suchen', query: 'xyznichtda' })) as {
      resultCount: number;
      hinweis: string;
    };
    expect(res.resultCount).toBe(0);
    expect(res.hinweis).toContain('Keine Gerichtsentscheidungen');
  });
});
