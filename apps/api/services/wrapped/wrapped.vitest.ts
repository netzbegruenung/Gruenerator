import { describe, expect, it } from 'vitest';

import { toHeadDoc, type HeadDoc } from '../notebook/notebookOverviewService.js';

import { buildLvWrapped, editionMonths, MIN_DATED_DOCUMENTS, omitSection } from './lvWrapped.js';
import { estimateQuiz, pickLeaderQuiz, pickTermQuiz } from './quiz.js';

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
