import {
  type WrappedLv,
  type WrappedMe,
  type WrappedPlatform,
  type WrappedQuiz,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { type GeneralData, generalPlan, generalShareCard, personalShareCard } from './generalStory';
import { carTrip } from '../format';

import { lvNotebookPath, lvPlan, wordOption } from './lvStory';
import { buildSlidePlan } from './plan';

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
  usage,
  quizzes: { feature: quiz, energy: null },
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

const me = (over: Partial<WrappedMe> = {}): WrappedMe => ({
  edition: '2026',
  firstName: null,
  works: { ...noWorks, chats: 3 },
  usage: null,
  quiz: null,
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
    expect(plan).not.toContain('intro-du');
    expect(plan).not.toContain('reveal-du-werke');
  });

  it('builds the personal chapter only from what exists', () => {
    const plan = generalPlan(general());
    expect(plan).toEqual(expect.arrayContaining(['intro-du', 'reveal-du-werke']));
    expect(plan).not.toContain('quiz-du-werkzeug');
    expect(plan).not.toContain('reveal-du-nutzung');
  });

  it('skips the personal chapter while it has not loaded', () => {
    const plan = generalPlan(general({ me: null }));
    expect(plan).not.toContain('intro-du');
    expect(plan).not.toContain('info-du-leer');
    expect(plan.slice(-2)).toEqual(['share', 'outro']);
  });
});

describe('share cards', () => {
  it('counts created things as works, never messages or words', () => {
    const card = personalShareCard(
      me({
        works: { ...noWorks, chats: 3, documents: 2, user_messages: 40, assistant_words: 9000 },
      })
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
    quizzes: { month: quiz, topic: null, term: null },
  } as unknown as WrappedLv;

  it('keeps only the chapters that have data', () => {
    expect(lvPlan({ lv, stories: [] })).toEqual([
      'intro',
      'reveal-dokumente',
      'quiz-monat',
      'reveal-verlauf',
      'share',
      'outro',
    ]);
  });

  it('drops the monthly chapter, quiz included, when nothing is dated', () => {
    const plan = lvPlan({ lv: { ...lv, totals: { ...lv.totals, dated: 0 } }, stories: [] });
    expect(plan).not.toContain('quiz-monat');
    expect(plan).not.toContain('reveal-verlauf');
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

describe('lvNotebookPath', () => {
  it('links the overview under the notebook slug, not the registry id', () => {
    expect(lvNotebookPath('berlin')).toBe('/notebooks/berlin/uebersicht');
  });
});
