import {
  type WrappedIndexResponse,
  type WrappedMe,
  type WrappedPlatform,
  type WrappedQuiz,
} from '@gruenerator/contracts';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { formatCount, SINCE } from '../format';
import { type QuizModel } from '../quiz/engine';
import { type ShareCard } from '../share/share-kit';

import { buildSlidePlan, type SlideEntry } from './plan';

export interface GeneralData {
  index: WrappedIndexResponse;
  platform: WrappedPlatform;
  /** `null` while loading or when the personal chapter failed. */
  me: WrappedMe | null;
}

/** Counted on the work slides, but not a created thing: summing them would turn words into works. */
const NOT_A_WORK = new Set(['chat_messages', 'user_messages', 'assistant_words']);

const worksTotal = (works: Record<string, number>) =>
  Object.entries(works).reduce((sum, [kind, count]) => sum + (NOT_A_WORK.has(kind) ? 0 : count), 0);

export const hasPersonalData = ({ me }: GeneralData): boolean =>
  me !== null && (me.usage !== null || worksTotal(me.works) > 0);

const hasUsage = ({ platform }: GeneralData) => platform.usage !== null;

const TEMPLATE: readonly SlideEntry<GeneralData>[] = [
  'intro',
  { when: ({ platform }) => platform.works.length > 0, slides: ['reveal-werke'] },
  {
    when: (d) => hasUsage(d) && d.platform.quizzes.feature !== null,
    slides: ['quiz-funktion'],
  },
  {
    when: (d) => (d.platform.usage?.byFeature.length ?? 0) > 0,
    slides: ['reveal-funktionen'],
  },
  { when: hasUsage, slides: ['reveal-anfragen'] },
  {
    when: (d) => hasUsage(d) && d.platform.quizzes.energy !== null,
    slides: ['quiz-strom'],
  },
  { when: hasUsage, slides: ['info-fussabdruck'] },
  {
    when: hasPersonalData,
    slides: [
      'intro-du',
      { when: ({ me }) => me !== null && worksTotal(me.works) > 0, slides: ['reveal-du-werke'] },
      { when: ({ me }) => me?.quiz != null, slides: ['quiz-du-werkzeug'] },
      {
        when: ({ me }) => me?.usage != null,
        slides: ['reveal-du-nutzung', 'reveal-du-fussabdruck'],
      },
    ],
  },
  { when: (d) => d.me !== null && !hasPersonalData(d), slides: ['info-du-leer'] },
  'share',
  'outro',
];

export const generalPlan = (data: GeneralData): string[] => buildSlidePlan(TEMPLATE, data);

/** Turns an API quiz into the quiz the UI renders. */
export function toQuizModel(
  quiz: WrappedQuiz,
  question: string,
  format: (option: string | number) => string
): QuizModel {
  return { question, options: quiz.options.map(format), answer: quiz.answer };
}

export const featureOption = (option: string | number): string =>
  FEATURE_LABELS[option as keyof typeof FEATURE_LABELS] ?? String(option);

export const energyOption = (option: string | number): string => formatEnergy(Number(option));

export function generalShareCard(data: GeneralData): ShareCard {
  const { platform } = data;
  const works = worksTotal(Object.fromEntries(platform.works.map((w) => [w.kind, w.count])));
  const stats = [{ value: formatCount(works), label: 'Werke im Jahr 2026' }];
  if (platform.usage) {
    stats.push(
      { value: formatCount(platform.usage.requests), label: `Anfragen ${SINCE}` },
      { value: formatEnergy(platform.usage.energyWh), label: `Strom ${SINCE}` },
      { value: formatGrams(platform.usage.emissionsG), label: `CO₂ ${SINCE}` }
    );
  }
  return { kicker: 'Grünerator Wrapped 2026', headline: 'Unser Jahr im Grünerator', stats };
}

export function personalShareCard(me: WrappedMe): ShareCard {
  const stats = [{ value: formatCount(worksTotal(me.works)), label: 'Werke im Jahr 2026' }];
  if (me.usage) {
    stats.push(
      { value: formatCount(me.usage.requests), label: `Anfragen ${SINCE}` },
      { value: formatCount(me.usage.activeDays), label: `aktive Tage ${SINCE}` }
    );
  }
  return { kicker: 'Mein Grünerator Wrapped 2026', headline: 'Mein Jahr im Grünerator', stats };
}
