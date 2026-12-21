import { describe, expect, it } from 'vitest';

import { toHeadDoc, type HeadDoc } from '../notebook/notebookOverviewService.js';

import { greenNames, klubHeadDocs, klubTopic } from './klubDocs.js';
import { findLvMatches, type LvProfile } from './lvMatch.js';
import { buildLvWrapped, editionMonths, MIN_DATED_DOCUMENTS, omitSection } from './lvWrapped.js';
import { creationQuiz, estimateQuiz, pickLeaderQuiz, pickTermQuiz } from './quiz.js';
import { formatOf } from './yearActivity.js';
import {
  extrapolateFootprint,
  summarizeChatTools,
  summarizePlatformYear,
  summarizeUserYear,
} from './yearStats.js';

let nextId = 0;
function doc(payload: Record<string, unknown>): HeadDoc {
  return toHeadDoc(++nextId, payload);
}

const computedAt = new Date('2026-12-01T00:00:00+01:00');

describe('pickLeaderQuiz', () => {
  const ranked = [
    { value: 'a', count: 30 },
    { value: 'b', count: 20 },
    { value: 'c', count: 10 },
    { value: 'd', count: 5 },
  ];

  it('asks only when the leader is clearly ahead', () => {
    expect(pickLeaderQuiz(ranked, 's')).not.toBeNull();
    expect(pickLeaderQuiz([{ value: 'a', count: 21 }, ...ranked.slice(1)], 's')).toBeNull();
  });

  it('offers four distinct options with the leader at the answer index', () => {
    const quiz = pickLeaderQuiz(ranked, 'seed');
    expect(quiz?.kind).toBe('pick');
    expect(new Set<unknown>(quiz?.options).size).toBe(4);
    expect(quiz?.options[quiz.answer]).toBe('a');
  });

  it('needs three wrong answers', () => {
    expect(pickLeaderQuiz(ranked.slice(0, 3), 's')).toBeNull();
  });

  it('keeps the answer position stable for the same seed', () => {
    expect(pickLeaderQuiz(ranked, 'x')).toEqual(pickLeaderQuiz(ranked, 'x'));
  });
});

describe('pickTermQuiz', () => {
  it('takes wrong answers from other LVs, never from the own words', () => {
    const quiz = pickTermQuiz(
      'kohle',
      new Set(['kohle', 'tagebau']),
      ['tagebau', 'werft', 'alm', 'kiez'],
      's'
    );
    expect(quiz?.options).toHaveLength(4);
    expect(quiz?.options).not.toContain('tagebau');
    expect(quiz?.options[quiz.answer]).toBe('kohle');
  });

  it('gives up without three foreign words', () => {
    expect(pickTermQuiz('kohle', new Set(['kohle']), ['werft', 'werft', 'alm'], 's')).toBeNull();
  });
});

describe('estimateQuiz', () => {
  it('lists orders of magnitude ascending with the value as the answer', () => {
    const quiz = estimateQuiz(12_345, 'seed');
    if (quiz?.kind !== 'estimate') throw new Error('expected an estimate');
    expect([...quiz.options].sort((a, b) => a - b)).toEqual(quiz.options);
    expect(quiz.options[quiz.answer]).toBe(12_000);
  });

  it('has no question without a value', () => {
    expect(estimateQuiz(0, 's')).toBeNull();
  });
});

describe('editionMonths', () => {
  it('covers January to November', () => {
    const months = editionMonths();
    expect(months[0]).toBe('2026-01');
    expect(months.at(-1)).toBe('2026-11');
    expect(months).toHaveLength(11);
  });
});

describe('buildLvWrapped', () => {
  function lvDocs(n: number, over: (i: number) => Record<string, unknown> = () => ({})) {
    return Array.from({ length: n }, (_, i) =>
      doc({
        published_at: `2026-${String((i % 11) + 1).padStart(2, '0')}-1${i % 9}T10:00:00+01:00`,
        primary_topic: i % 3 === 0 ? 'klima' : 'mobilitaet',
        source_type: i % 4 === 0 ? 'fraktion' : 'landesverband',
        content_type: 'pressemitteilung',
        content_type_label: 'Pressemitteilung',
        ...over(i),
      })
    );
  }

  const build = (docs: HeadDoc[]) =>
    buildLvWrapped({
      lvId: 'berlin',
      name: 'Grüne Berlin',
      docs,
      allLvDocs: null,
      baseline: null,
      computedAt,
    });

  it('builds no story below the minimum of dated documents', () => {
    const result = build(lvDocs(MIN_DATED_DOCUMENTS - 1));
    expect(result.payload).toBeNull();
    expect(result.dated).toBe(MIN_DATED_DOCUMENTS - 1);
  });

  it('counts year-precision documents in the total, not in any month', () => {
    const guessed = lvDocs(5, () => ({
      published_at: '2026-06-15T00:00:00+02:00',
      date_precision: 'year',
    }));
    const { payload } = build([...lvDocs(40), ...guessed]);
    expect(payload?.totals.documents).toBe(45);
    expect(payload?.totals.dated).toBe(40);
    expect(payload?.monthly.reduce((sum, m) => sum + m.count, 0)).toBe(40);
  });

  it('splits party and Fraktion', () => {
    const { payload } = build(lvDocs(40));
    expect(payload?.totals.fraktion).toBe(10);
    expect(payload?.totals.party).toBe(30);
  });

  it('names the strongest month and reads month keys as written', () => {
    const march = lvDocs(10, () => ({ published_at: '2026-03-31T23:30:00+02:00' }));
    const { payload } = build([...lvDocs(33), ...march]);
    expect(payload?.strongestMonth?.month).toBe('2026-03');
    expect(payload?.busiestDay).toEqual({ day: '2026-03-31', count: 10 });
  });

  it('keeps only people named in several documents', () => {
    const named = lvDocs(40, (i) => ({
      persons: i < 3 ? ['Nina Stahr'] : i < 4 ? ['Eine Person'] : [],
    }));
    const { payload } = build(named);
    expect(payload?.persons).toEqual([{ person: 'Nina Stahr', count: 3 }]);
  });

  it('omit blanks a section together with its quiz', () => {
    const { payload } = build(lvDocs(40));
    if (!payload) throw new Error('expected a story');
    const withoutTopics = omitSection(payload, 'topics');
    expect(withoutTopics.topics).toEqual([]);
    expect(withoutTopics.quizzes.topic).toBeNull();
    expect(withoutTopics.persons).toEqual(payload.persons);
  });
});

describe('dev fixture', () => {
  it('matches the contract the seed writes against', async () => {
    const { wrappedLvSchema, wrappedPlatformSchema } = await import('@gruenerator/contracts');
    const { DEV_LV_STORIES, DEV_PLATFORM } = await import('./devFixture.js');
    expect(wrappedPlatformSchema.safeParse(DEV_PLATFORM).success).toBe(true);
    for (const story of DEV_LV_STORIES) {
      expect(wrappedLvSchema.safeParse(story).success).toBe(true);
      const month = story.quizzes.month;
      expect(month && new Set<unknown>(month.options).size).toBe(4);
    }
  });
});

describe('findLvMatches', () => {
  // Climate leads everywhere; what differs is the leaning around it.
  const baseline = new Map([
    ['klima', 0.4],
    ['mobilitaet', 0.2],
    ['wohnen', 0.2],
    ['landwirtschaft', 0.2],
  ] as const);
  const profile = (
    lvId: LvProfile['lvId'],
    shares: Record<string, number>,
    words: Record<string, number> = {}
  ): LvProfile => ({
    lvId,
    name: lvId,
    shares: new Map(Object.entries(shares)) as LvProfile['shares'],
    words: new Map(Object.entries(words)),
    documents: 100,
  });
  const profiles = [
    profile('berlin', { klima: 0.4, mobilitaet: 0.3, wohnen: 0.25, landwirtschaft: 0.05 }),
    profile('hamburg', { klima: 0.42, mobilitaet: 0.28, wohnen: 0.27, landwirtschaft: 0.03 }),
    profile('bayern', { klima: 0.45, mobilitaet: 0.15, wohnen: 0.1, landwirtschaft: 0.3 }),
    profile('sachsen', { klima: 0.38, mobilitaet: 0.14, wohnen: 0.12, landwirtschaft: 0.36 }),
  ];

  it('pairs LVs that lean the same way, not the ones with the same leader', () => {
    const matches = findLvMatches(profiles, baseline, 's');
    expect(matches.get('berlin')?.match?.lvId).toBe('hamburg');
    expect(matches.get('bayern')?.match?.lvId).toBe('sachsen');
  });

  it('names the topics both write more about than average, strongest first', () => {
    const match = findLvMatches(profiles, baseline, 's').get('berlin')?.match;
    expect(match?.shared).toEqual(['mobilitaet', 'wohnen']);
  });

  it('names words both use clearly more often, never words only one or two LVs know', () => {
    // "hitzeschutz": common to all four, heavy in berlin and hamburg. "senat": berlin and hamburg only (local).
    const withWords = [
      profile(
        'berlin',
        { klima: 0.4, mobilitaet: 0.3, wohnen: 0.25, landwirtschaft: 0.05 },
        { hitzeschutz: 20, senat: 30, wahl: 5 }
      ),
      profile(
        'hamburg',
        { klima: 0.42, mobilitaet: 0.28, wohnen: 0.27, landwirtschaft: 0.03 },
        { hitzeschutz: 18, senat: 25, wahl: 5 }
      ),
      profile(
        'bayern',
        { klima: 0.45, mobilitaet: 0.15, wohnen: 0.1, landwirtschaft: 0.3 },
        { hitzeschutz: 2, wahl: 5 }
      ),
      profile(
        'sachsen',
        { klima: 0.38, mobilitaet: 0.14, wohnen: 0.12, landwirtschaft: 0.36 },
        { hitzeschutz: 2, wahl: 5 }
      ),
    ];
    const match = findLvMatches(withWords, baseline, 's').get('berlin')?.match;
    expect(match?.lvId).toBe('hamburg');
    expect(match?.words).toEqual(['hitzeschutz']);
  });

  it('gives no match when nobody leans the same way', () => {
    const lonely = [
      profile('berlin', { klima: 0.4, mobilitaet: 0.4, wohnen: 0.1, landwirtschaft: 0.1 }),
      profile('bayern', { klima: 0.4, mobilitaet: 0.0, wohnen: 0.3, landwirtschaft: 0.3 }),
    ];
    expect(findLvMatches(lonely, baseline, 's').get('berlin')).toEqual({ match: null, quiz: null });
  });
});

describe('formatOf', () => {
  it('maps thread kinds and generator types, unknown ones to a safe default', () => {
    expect(formatOf('t:notebook')).toBe('notebook');
    expect(formatOf('t:something-new')).toBe('chat');
    expect(formatOf('g:antrag_simple')).toBe('antrag');
    expect(formatOf('g:gruene_jugend')).toBe('other');
  });
});

describe('extrapolateFootprint', () => {
  it('scales by requests and counts the start month by its days in the window', () => {
    const monthly = [
      { month: '2026-07', chat: 100, generators: 0 },
      // 11.08.: 21 of 31 days in the window → 31 × 21/31 = 21 requests.
      { month: '2026-08', chat: 31, generators: 0 },
      { month: '2026-09', chat: 79, generators: 0 },
    ];
    // 210 requests in total, 100 in the window → factor 2.1.
    expect(
      extrapolateFootprint(monthly, { energyWh: 1000, emissionsG: 300 }, '2026-08-11')
    ).toEqual({
      energyWh: 2100,
      emissionsG: 630,
    });
  });

  it('gives up without requests or energy in the window', () => {
    const monthly = [{ month: '2026-07', chat: 100, generators: 0 }];
    expect(
      extrapolateFootprint(monthly, { energyWh: 1000, emissionsG: 1 }, '2026-08-11')
    ).toBeNull();
  });
});

describe('summarizePlatformYear', () => {
  const owners = Array.from({ length: 20 }, (_, i) => `u${i}`);
  // u0 sends 20 requests, u1 19, … u19 1.
  const rows = owners.flatMap((owner, i) => [
    { owner, month: '2026-03', source: 't:chat', n: 20 - i },
  ]);
  rows.push({ owner: 'u0', month: '2026-01', source: 'g:social', n: 10 });

  it('splits months into chat and generators and counts every request once', () => {
    const year = summarizePlatformYear(rows, []);
    expect(year?.requests).toBe(210 + 10);
    expect(year?.activeUsers).toBe(20);
    expect(year?.monthly).toHaveLength(11);
    expect(year?.monthly[0]).toEqual({ month: '2026-01', chat: 0, generators: 10 });
    expect(year?.monthly[2]).toEqual({ month: '2026-03', chat: 210, generators: 0 });
  });

  it('publishes only tiers that hold enough people', () => {
    // 25 % of 20 = 5 people (u0 has 30, u4 has 16); 10 % would be 2 people.
    expect(summarizePlatformYear(rows, [])?.tiers).toEqual([
      { top: 25, minRequests: 16 },
      { top: 50, minRequests: 11 },
    ]);
  });

  it('is null with fewer people than the group threshold', () => {
    expect(summarizePlatformYear(rows.slice(0, 3), [])).toBeNull();
  });
});

describe('summarizeUserYear', () => {
  it('finds the strongest month, the longest streak across a month end and the rhythm', () => {
    const year = summarizeUserYear(
      [
        { day: '2026-03-30', hour: 23, source: 't:chat', n: 2 },
        { day: '2026-03-31', hour: 23, source: 't:chat', n: 1 },
        { day: '2026-04-01', hour: 9, source: 'g:rede', n: 1 },
        { day: '2026-04-10', hour: 23, source: 't:notebook', n: 5 },
      ],
      '2025-12-07',
      []
    );
    expect(year?.requests).toBe(9);
    expect(year?.activeDays).toBe(4);
    expect(year?.memberSince).toBe('2025-12-07');
    expect(year?.strongestMonth).toEqual({ month: '2026-04', requests: 6 });
    expect(year?.longestStreak).toEqual({ days: 3, start: '2026-03-30', end: '2026-04-01' });
    expect(year?.hours[23]).toBe(8);
    // 2026-03-30 is a Monday, 2026-04-10 a Friday.
    expect(year?.weekdays[0]).toBe(2);
    expect(year?.weekdays[4]).toBe(5);
    expect(year?.formats[0]).toEqual({ format: 'notebook', count: 5 });
  });

  it('is null without any request', () => {
    expect(summarizeUserYear([], null, [])).toBeNull();
  });
});

describe('summarizeChatTools', () => {
  it('counts an answer once per kind, whether intent or tool call says it', () => {
    const tools = summarizeChatTools(
      [
        // early-year router branch: only the intent
        { owner: 'a', keys: ['i:sharepic'], n: 3 },
        // loop turn: intent and tool name both say sharepic, plus a web search
        { owner: 'b', keys: ['i:agentic', 't:edit_sharepic', 't:sharepic', 't:web_search'], n: 2 },
        // plumbing only: not counted
        { owner: 'c', keys: ['i:direct', 't:rezept_laden'], n: 9 },
      ],
      1
    );
    expect(tools).toEqual([
      { tool: 'sharepic', count: 5 },
      { tool: 'websuche', count: 2 },
    ]);
  });

  it('drops kinds fewer people used than the threshold', () => {
    const rows = ['a', 'b', 'c'].map((owner) => ({ owner, keys: ['i:web'], n: 1 }));
    rows.push({ owner: 'a', keys: ['i:compute'], n: 50 });
    expect(summarizeChatTools(rows, 3)).toEqual([{ tool: 'websuche', count: 3 }]);
  });
});

describe('creationQuiz', () => {
  it('asks only about things that were made, never about lookups', () => {
    const quiz = creationQuiz(
      [
        { tool: 'parteiwissen', count: 900 },
        { tool: 'websuche', count: 500 },
        { tool: 'sharepic', count: 300 },
        { tool: 'bild', count: 100 },
        { tool: 'dokument', count: 90 },
        { tool: 'praesentation', count: 10 },
      ],
      'seed'
    );
    expect(quiz?.kind).toBe('pick');
    expect(quiz?.options).toHaveLength(4);
    expect(quiz?.options).not.toContain('parteiwissen');
    expect(quiz?.options).not.toContain('websuche');
    expect(quiz && quiz.options[quiz.answer]).toBe('sharepic');
  });
});

describe('klub docs (Nationalrat motions for Österreich)', () => {
  const window = { from: '2026-01-01T00:00:00+01:00', to: '2026-12-01T00:00:00+01:00' };
  const person = (id: string, vorname: string, nachname: string, frak: string[]) => ({
    vorname,
    nachname,
    Attribute: { uri: `/person/${id}`, frak },
  });
  const motion = (over: Record<string, unknown>) => ({
    HIS_URL: `/gegenstand/XXVIII/A/${++nextId}`,
    DATUMSORT: '20260310',
    Fraktionen: '["GRÜNE"]',
    Personen: '["1"]',
    THEMEN: '["Klima, Umwelt und Energie"]',
    DOKTYP_LANG: 'Selbständiger Entschließungsantrag',
    ...over,
  });

  it('prefers a specific subject area over the catch-alls', () => {
    expect(klubTopic(['Inneres und Recht', 'Verkehr und Infrastruktur'])).toBe('mobilitaet');
    expect(klubTopic(['Inneres und Recht'])).toBe('justiz');
    expect(klubTopic(['Sport'])).toBe('kultur');
    expect(klubTopic(['Unbekannt'])).toBeNull();
    expect(klubTopic([])).toBeNull();
  });

  it('names only people who sat for the Greens', () => {
    const names = greenNames([
      person('1', 'Meri', 'Disoski', ['GRÜNE']),
      person('2', 'Herbert', 'Kickl', ['FPÖ']),
      { vorname: 'Ohne', nachname: 'Uri', Attribute: { frak: ['GRÜNE'] } },
    ]);
    expect([...names]).toEqual([['1', 'Meri Disoski']]);
  });

  it('keeps green motions inside the window, as Klub documents', () => {
    const names = new Map([['1', 'Meri Disoski']]);
    const docs = klubHeadDocs(
      [
        motion({ Personen: '["1","2"]', Fraktionen: '["SPÖ","GRÜNE"]' }),
        motion({ Fraktionen: '["FPÖ"]' }),
        motion({ DATUMSORT: '20261205' }),
        motion({ DATUMSORT: '20251231' }),
      ],
      names,
      window
    );
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      publishedAt: '2026-03-10T00:00:00+00:00',
      primaryTopic: 'klima',
      persons: ['Meri Disoski'],
      sourceType: 'fraktion',
      keywords: [],
    });
  });

  it('carries a story past the minimum on its own', () => {
    const rows = Array.from({ length: MIN_DATED_DOCUMENTS }, (_, i) =>
      motion({ DATUMSORT: `202605${String((i % 28) + 1).padStart(2, '0')}` })
    );
    const docs = klubHeadDocs(rows, new Map([['1', 'Meri Disoski']]), window);
    const built = buildLvWrapped({
      lvId: 'oesterreich',
      name: 'Grüne Österreich',
      docs,
      allLvDocs: null,
      baseline: null,
      computedAt,
    });
    expect(built.payload?.totals.fraktion).toBe(MIN_DATED_DOCUMENTS);
    expect(built.payload?.topics[0]?.topic).toBe('klima');
    expect(built.payload?.persons[0]).toEqual({
      person: 'Meri Disoski',
      count: MIN_DATED_DOCUMENTS,
    });
  });
});
