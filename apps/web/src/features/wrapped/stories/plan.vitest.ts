import {
  type WrappedLv,
  type WrappedMe,
  type WrappedPlatform,
  type WrappedQuiz,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  type GeneralData,
  generalPlan,
  generalShareCard,
  persona,
  personalShareCard,
  rhythm,
  topTier,
} from './generalStory';
import { carTrip } from '../format';

import { lvNotebookPath, lvPlace, lvPlan, matchDeck, wordOption } from './lvStory';
import { buildSlidePlan, isLeadIn, needsLeadIn } from './plan';

const quiz: WrappedQuiz = { kind: 'pick', options: ['a', 'b'], answer: 0 };

const usage: NonNullable<WrappedPlatform['usage']> = {
  since: '2026-07-24',
  activeUsers: 10,
  requests: 100,
  images: 1,
  transcriptions: 1,
  searches: 1,
  byFeature: [{ feature: 'chat', requests: 100 }],
  energyWh: 50,
  emissionsG: 20,
  measuredShare: 0.4,
};

const platform: WrappedPlatform = {
  edition: '2026',
  computedAt: '2026-12-01',
  works: [{ kind: 'chats', count: 5 }],
  year: null,
  usage,
  quizzes: { feature: quiz, energy: null, format: null, tool: null },
};

const year: NonNullable<WrappedPlatform['year']> = {
  requests: 1000,
  activeUsers: 50,
  monthly: [{ month: '2026-01', chat: 0, generators: 10 }],
  formats: [{ format: 'chat', count: 900 }],
  tools: [{ tool: 'parteiwissen', count: 300 }],
  tiers: [
    { top: 10, minRequests: 90 },
    { top: 50, minRequests: 9 },
  ],
  footprint: null,
};

const madeYear = { ...year, tools: [...year.tools, { tool: 'sharepic' as const, count: 9 }] };

const hours = (at: Record<number, number>) => Array.from({ length: 24 }, (_, h) => at[h] ?? 0);

const meYear: NonNullable<WrappedMe['year']> = {
  requests: 120,
  memberSince: '2025-12-07',
  activeDays: 30,
  strongestMonth: { month: '2026-09', requests: 40 },
  longestStreak: { days: 5, start: '2026-09-01', end: '2026-09-05' },
  hours: hours({ 21: 100, 10: 20 }),
  weekdays: [10, 80, 10, 10, 10, 0, 0],
  formats: [
    { format: 'social', count: 80 },
    { format: 'chat', count: 40 },
  ],
  tools: [{ tool: 'sharepic', count: 12 }],
};

const noWorks = {
  chats: 0,
  user_messages: 0,
  assistant_words: 0,
  documents: 0,
  designs: 0,
  ai_images: 0,
  subtitled_videos: 0,
  deep_research: 0,
};

const meUsage: NonNullable<WrappedMe['usage']> = {
  since: '2026-07-24',
  requests: 40,
  activeDays: 12,
  busiestDay: null,
  byFeature: [{ feature: 'chat', requests: 40 }],
  energyWh: 5,
  emissionsG: 2,
};

const me = (over: Partial<WrappedMe> = {}): WrappedMe => ({
  edition: '2026',
  firstName: null,
  works: { ...noWorks, chats: 3 },
  year: null,
  usage: null,
  quiz: null,
  toolQuiz: null,
  ...over,
});

const general = (over: Partial<GeneralData> = {}): GeneralData => ({
  index: { edition: '2026', from: '', to: '', usageFrom: '2026-07-24', platform, stories: [] },
  platform,
  me: me(),
  ...over,
});

describe('buildSlidePlan', () => {
  it('drops a group whose condition fails, with everything inside', () => {
    const plan = buildSlidePlan<{ on: boolean }>(
      ['a', { when: (d) => d.on, slides: ['b', { when: () => true, slides: ['c'] }] }, 'd'],
      { on: false }
    );
    expect(plan).toEqual(['a', 'd']);
  });

  it('keeps a slide only once', () => {
    expect(buildSlidePlan(['a', 'a'], {})).toEqual(['a']);
  });
});

describe('generalPlan', () => {
  it('drops usage slides and their quizzes when usage is missing', () => {
    const plan = generalPlan(general({ platform: { ...platform, usage: null } }));
    expect(plan).not.toContain('quiz-funktion');
    expect(plan).not.toContain('reveal-anfragen');
    expect(plan).toContain('reveal-werke');
  });

  it('drops the energy quiz without a question but keeps the footprint', () => {
    const plan = generalPlan(general());
    expect(plan).not.toContain('quiz-strom');
    expect(plan).toContain('info-fussabdruck');
  });

  it('shows one friendly slide when the person has nothing yet', () => {
    const plan = generalPlan(general({ me: me({ works: noWorks }) }));
    expect(plan).toContain('info-du-leer');
    expect(plan).not.toContain('reveal-du-werke');
  });

  it('builds the personal chapter only from what exists', () => {
    const plan = generalPlan(general());
    expect(plan).toEqual(expect.arrayContaining(['intro-du', 'reveal-du-werke']));
    expect(plan).not.toContain('quiz-du-werkzeug');
    expect(plan).not.toContain('reveal-du-nutzung');
  });

  it('shows what the chat made only when something was made', () => {
    const plan = generalPlan(general({ platform: { ...platform, year: madeYear } }));
    expect(plan).toContain('reveal-erstellt');
    const lookupsOnly = generalPlan(general({ platform: { ...platform, year } }));
    expect(lookupsOnly).not.toContain('reveal-erstellt');
    expect(lookupsOnly).not.toContain('intro-erstellt');
  });

  it('skips the personal chapter while it has not loaded', () => {
    const plan = generalPlan(general({ me: null }));
    expect(plan).not.toContain('intro-du');
    expect(plan).not.toContain('info-du-leer');
    expect(plan.slice(-3)).toEqual(['share', 'bundestag', 'outro']);
  });
});

/** Spotify's rhythm: every result slide follows a quiz or a transition slide. */
function coldOpens(plan: string[]): string[] {
  return plan.filter((id, i) => needsLeadIn(id) && !isLeadIn(plan[i - 1] ?? ''));
}

describe('lead-ins', () => {
  const fullUsage = { ...usage, byFeature: [{ feature: 'chat' as const, requests: 100 }] };
  const variants: GeneralData[] = [
    general(),
    general({ me: null }),
    general({ me: me({ works: noWorks }) }),
    general({ me: me({ usage: meUsage, quiz }) }),
    general({ me: me({ usage: meUsage }) }),
    general({ me: me({ works: noWorks, usage: meUsage }) }),
    general({
      platform: {
        ...platform,
        usage: fullUsage,
        quizzes: { feature: null, energy: quiz, format: null, tool: null },
      },
    }),
    general({ platform: { ...platform, year }, me: me({ year: meYear }) }),
    general({ platform: { ...platform, year }, me: me({ works: noWorks, year: meYear }) }),
    general({ platform: { ...platform, year: madeYear }, me: me({ year: meYear }) }),
    general({
      platform: {
        ...platform,
        year: madeYear,
        quizzes: { feature: null, energy: null, format: null, tool: quiz },
      },
      me: me({ year: meYear, toolQuiz: quiz, usage: meUsage }),
    }),
  ];

  it('never opens a general reveal cold', () => {
    for (const data of variants) expect(coldOpens(generalPlan(data))).toEqual([]);
  });

  it('puts a transition where the quiz is missing, and none where it exists', () => {
    const withQuiz = generalPlan(general());
    expect(withQuiz).toContain('quiz-funktion');
    expect(withQuiz).not.toContain('intro-funktionen');
    const withoutQuiz = generalPlan(
      general({
        platform: {
          ...platform,
          quizzes: { feature: null, energy: null, format: null, tool: null },
        },
      })
    );
    expect(withoutQuiz).toContain('intro-funktionen');
  });

  it('never opens an lv reveal cold', () => {
    const full = {
      totals: { documents: 10, dated: 8, party: 5, fraktion: 5 },
      monthly: [{ month: '2026-01', count: 4 }],
      strongestMonth: null,
      busiestDay: null,
      topics: [{ topic: 'klima', count: 3, share: 0.3 }],
      standout: { topic: 'klima', share: 0.3, baselineShare: 0.1 },
      terms: [{ term: 'radweg', score: 1 }],
      persons: [{ name: 'A', count: 3 }],
      match: { lvId: 'hessen', name: 'Grüne Hessen', similarity: 0.6, shared: ['klima'] },
      quizzes: { month: null, topic: quiz, term: null, match: null },
    } as unknown as WrappedLv;
    const plan = lvPlan({ lv: full, stories: [] });
    expect(coldOpens(plan)).toEqual([]);
    expect(plan.slice(-5)).toEqual(['intro-match', 'reveal-match', 'share', 'bundestag', 'outro']);
    // The comparison carries on the topics chapter, without a lead-in of its own.
    expect(plan[plan.indexOf('reveal-themen') + 1]).toBe('info-besonders');
  });
});

describe('share cards', () => {
  it('counts created things as works, never messages or words', () => {
    const card = personalShareCard(
      me({
        works: { ...noWorks, chats: 3, documents: 2, user_messages: 40, assistant_words: 9000 },
      }),
      null
    );
    expect(card.stats[0]).toEqual({ value: '5', label: 'Werke im Jahr 2026' });
    const platformCard = generalShareCard(
      general({
        platform: {
          ...platform,
          works: [
            { kind: 'chats', count: 5 },
            { kind: 'chat_messages', count: 500 },
          ],
        },
      })
    );
    expect(platformCard.stats[0]?.value).toBe('5');
  });
});

describe('lvPlan', () => {
  const lv = {
    totals: { documents: 10, dated: 8, party: 5, fraktion: 5 },
    monthly: [{ month: '2026-01', count: 4 }],
    strongestMonth: { month: '2026-01', count: 4 },
    busiestDay: null,
    topics: [],
    standout: null,
    terms: [],
    persons: [],
    match: null,
    quizzes: { month: quiz, topic: null, term: null, match: null },
  } as unknown as WrappedLv;

  it('keeps only the chapters that have data', () => {
    expect(lvPlan({ lv, stories: [] })).toEqual([
      'intro',
      'intro-dokumente',
      'reveal-dokumente',
      'quiz-monat',
      'reveal-verlauf',
      'share',
      'bundestag',
      'outro',
    ]);
  });

  it('drops the monthly chapter, quiz included, when nothing is dated', () => {
    const plan = lvPlan({ lv: { ...lv, totals: { ...lv.totals, dated: 0 } }, stories: [] });
    expect(plan).not.toContain('quiz-monat');
    expect(plan).not.toContain('reveal-verlauf');
  });
});

describe('matchDeck', () => {
  const lv = { lvId: 'berlin', quizzes: { match: null } } as unknown as WrappedLv;
  const stories = ['berlin', 'hessen', 'bayern', 'sachsen', 'saarland'].map((lvId) => ({
    lvId: lvId as WrappedLv['lvId'],
    name: lvId,
  }));

  it('swipes away the wrong quiz answers and ends on the match', () => {
    const withQuiz = {
      ...lv,
      quizzes: {
        match: { kind: 'pick', options: ['hessen', 'nordrhein-westfalen', 'bayern'], answer: 1 },
      },
    } as unknown as WrappedLv;
    expect(matchDeck({ lv: withQuiz, stories }, 'nordrhein-westfalen')).toEqual([
      'hessen',
      'bayern',
      'nordrhein-westfalen',
    ]);
  });

  it('fills the deck with other stories, never the own one', () => {
    expect(matchDeck({ lv, stories }, 'nordrhein-westfalen')).toEqual([
      'hessen',
      'bayern',
      'sachsen',
      'nordrhein-westfalen',
    ]);
  });
});

describe('wording helpers', () => {
  it('puts CO₂ in car metres or kilometres (164 g per person-km)', () => {
    expect(carTrip(98_000)).toBe('598 km');
    expect(carTrip(500)).toBe('3.049 m');
  });

  it('capitalises lemma answers in the term quiz', () => {
    expect(wordOption('radweg')).toBe('Radweg');
  });
});

describe('lvPlace', () => {
  it('names the region the way people say it', () => {
    expect(lvPlace({ lvId: 'berlin', name: 'Grüne Berlin' })).toBe('in Berlin');
    expect(lvPlace({ lvId: 'saarland', name: 'Grüne Saarland' })).toBe('im Saarland');
  });
});

describe('lvNotebookPath', () => {
  it('links the overview under the notebook slug, not the registry id', () => {
    expect(lvNotebookPath('berlin')).toBe('/notebooks/berlin/uebersicht');
  });
});

describe('year chapter', () => {
  it('shows the whole year instead of the usage window, and keeps the footprint', () => {
    const plan = generalPlan(general({ platform: { ...platform, year } }));
    expect(plan).toEqual(expect.arrayContaining(['reveal-jahr']));
    expect(plan).not.toContain('reveal-funktionen');
    expect(plan).not.toContain('reveal-anfragen');
    expect(plan).toContain('info-fussabdruck');
  });

  it('builds the six personal slides from the year, the ranking only with a tier', () => {
    const plan = generalPlan(
      general({ platform: { ...platform, year }, me: me({ year: meYear }) })
    );
    expect(plan).toEqual(
      expect.arrayContaining([
        'reveal-du-werke',
        'reveal-du-typ',
        'info-du-serie',
        'reveal-du-rhythmus',
        'reveal-du-einordnung',
      ])
    );
    const quiet = generalPlan(
      general({
        platform: { ...platform, year },
        me: me({ year: { ...meYear, requests: 3 } }),
      })
    );
    expect(quiet).not.toContain('reveal-du-einordnung');
  });
});

describe('persona', () => {
  it('reads the type from what the chat made first', () => {
    expect(persona(meYear).title).toBe('Sharepic-Profi');
    expect(
      persona({
        ...meYear,
        tools: [
          { tool: 'sharepic', count: 3 },
          { tool: 'bild', count: 3 },
          { tool: 'dokument', count: 3 },
        ],
      }).title
    ).toBe('Allrounder*in');
  });

  it('ignores lookups, then falls back to generator formats and plain text', () => {
    const lookups = { ...meYear, tools: [{ tool: 'websuche' as const, count: 50 }] };
    expect(persona(lookups).title).toBe('Social-Media-Macher*in');
    expect(persona({ ...lookups, formats: [{ format: 'chat', count: 9 }] }).title).toBe(
      'Text-Profi'
    );
  });
});

describe('rhythm', () => {
  it('spots the night owl and names the peak', () => {
    const r = rhythm(hours({ 23: 30, 14: 70 }), [0, 0, 100, 0, 0, 0, 0]);
    expect(r.title).toBe('Du bist eine Nachteule');
    expect(r.lead).toBe('Am meisten los war bei dir mittwochs gegen 14 Uhr.');
    expect(r.habit).toMatchObject({ share: 0.3, label: 'deiner Anfragen nach 22 Uhr' });
  });

  it('falls back to the steady rhythm', () => {
    expect(rhythm(hours({ 14: 10 }), [10, 0, 0, 0, 0, 0, 0]).title).toBe(
      'Du hast deinen festen Rhythmus'
    );
  });
});

describe('topTier', () => {
  it('picks the smallest tier reached', () => {
    expect(topTier(120, year.tiers)).toBe(10);
    expect(topTier(20, year.tiers)).toBe(50);
    expect(topTier(3, year.tiers)).toBeNull();
  });
});
