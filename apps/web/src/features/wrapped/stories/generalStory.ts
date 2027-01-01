import {
  isCreationTool,
  type WrappedChatTool,
  type WrappedFormat,
  type WrappedIndexResponse,
  type WrappedMe,
  type WrappedPlatform,
  type WrappedQuiz,
} from '@gruenerator/contracts';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { CHAT_TOOL_LABELS, formatCount, NOT_A_WORK, SINCE } from '../format';
import { type QuizModel } from '../quiz/engine';
import { type ShareCard } from '../share/share-kit';

import { buildSlidePlan, leadIn, type SlideEntry } from './plan';

export interface GeneralData {
  index: WrappedIndexResponse;
  platform: WrappedPlatform;
  /** `null` while loading or when the personal chapter failed. */
  me: WrappedMe | null;
}

const worksTotal = (works: Record<string, number>) =>
  Object.entries(works).reduce((sum, [kind, count]) => sum + (NOT_A_WORK.has(kind) ? 0 : count), 0);

export const hasPersonalData = ({ me }: GeneralData): boolean =>
  me !== null && (me.usage !== null || me.year !== null || worksTotal(me.works) > 0);

const hasUsage = ({ platform }: GeneralData) => platform.usage !== null;
const hasYear = ({ platform }: GeneralData) => platform.year !== null;
const myYear = ({ me }: GeneralData) => me?.year ?? null;
const hasMyWorks = ({ me }: GeneralData) => me !== null && worksTotal(me.works) > 0;

const TEMPLATE: readonly SlideEntry<GeneralData>[] = [
  'intro',
  { when: ({ platform }) => platform.works.length > 0, slides: ['intro-werke', 'reveal-werke'] },
  {
    when: hasYear,
    slides: [
      'intro-jahr',
      'reveal-jahr',
      {
        when: ({ platform }) => creations(platform.year?.tools ?? []).length > 0,
        slides: [
          ...leadIn<GeneralData>(
            'quiz-erstellt',
            (d) => d.platform.quizzes.tool !== null,
            'intro-erstellt'
          ),
          'reveal-erstellt',
        ],
      },
    ],
  },
  // Instances without the year figures keep the usage-window slides.
  {
    when: (d) => !hasYear(d),
    slides: [
      {
        when: (d) => (d.platform.usage?.byFeature.length ?? 0) > 0,
        slides: [
          ...leadIn<GeneralData>(
            'quiz-funktion',
            (d) => d.platform.quizzes.feature !== null,
            'intro-funktionen'
          ),
          'reveal-funktionen',
        ],
      },
      { when: hasUsage, slides: ['intro-anfragen', 'reveal-anfragen'] },
    ],
  },
  {
    when: hasUsage,
    slides: [
      ...leadIn<GeneralData>(
        'quiz-strom',
        (d) => d.platform.quizzes.energy !== null,
        'intro-fussabdruck'
      ),
      'info-fussabdruck',
    ],
  },
  { when: (d) => d.me !== null, slides: ['intro-du'] },
  {
    when: hasPersonalData,
    slides: [
      { when: hasMyWorks, slides: ['reveal-du-werke'] },
      {
        when: (d) => myYear(d) !== null,
        slides: [
          { when: ({ me }) => me?.toolQuiz != null, slides: ['quiz-du-erstellt'] },
          // Right after "Jetzt bist du dran" a second transition would be one too many.
          { when: (d) => d.me?.toolQuiz == null && hasMyWorks(d), slides: ['intro-du-typ'] },
          'reveal-du-typ',
          'info-du-serie',
          'intro-du-rhythmus',
          'reveal-du-rhythmus',
          {
            when: (d) => myTier(d) !== null,
            slides: ['intro-du-einordnung', 'reveal-du-einordnung'],
          },
        ],
      },
      {
        when: ({ me }) => me?.usage != null,
        slides: ['intro-du-fussabdruck', 'reveal-du-fussabdruck'],
      },
    ],
  },
  { when: (d) => d.me !== null && !hasPersonalData(d), slides: ['info-du-leer'] },
  'share',
  'bundestag',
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

export const toolOption = (option: string | number): string =>
  CHAT_TOOL_LABELS[option as WrappedChatTool] ?? String(option);

type ToolCounts = NonNullable<WrappedMe['year']>['tools'];

/** What the chat made, most first — lookups left out. */
export const creations = (tools: ToolCounts): ToolCounts =>
  tools.filter((t) => isCreationTool(t.tool));

/** Who someone is, from what they had the chat make most. */
const MAKER_PERSONAS: Partial<Record<WrappedChatTool, string>> = {
  sharepic: 'Sharepic-Profi',
  bild: 'Bildermacher*in',
  video: 'Reel-Macher*in',
  dokument: 'Dokumenten-Profi',
  praesentation: 'Folien-Profi',
  tabelle: 'Zahlenmensch',
  zusammenfassung: 'Auf-den-Punkt-Bringer*in',
};

/** Until June the text generators: someone who only used those is named after them. */
const GENERATOR_PERSONAS: Partial<Record<WrappedFormat, string>> = {
  social: 'Social-Media-Macher*in',
  universal: 'Allrounder*in',
  antrag: 'Antragsschreiber*in',
  rede: 'Redenschreiber*in',
  wahlprogramm: 'Programm-Macher*in',
  buergeranfragen: 'Antwortgeber*in',
  text_improver: 'Textfeiler*in',
  leichte_sprache: 'Klartext-Profi',
  custom_generator: 'Grünerator-Bastler*in',
};

/** Below this share of the top kind, with three or more kinds, someone is an Allrounder*in. */
const SPREAD_SHARE = 0.4;

export type Persona =
  | { basis: 'made'; title: string; top: WrappedChatTool | null; made: ToolCounts }
  | { basis: 'generator'; title: string; format: WrappedFormat }
  | { basis: 'text'; title: string };

/**
 * Nearly everyone works in the chat, so the place says nothing — what came out
 * of it does. Without anything made, the generators of the first half year
 * decide; without those, the person wrote texts.
 */
export function persona(year: NonNullable<WrappedMe['year']>): Persona {
  const made = creations(year.tools);
  const total = made.reduce((sum, t) => sum + t.count, 0);
  const top = made[0];
  if (top && total > 0) {
    if (top.count / total < SPREAD_SHARE && made.length >= 3) {
      return { basis: 'made', title: 'Allrounder*in', top: null, made };
    }
    return {
      basis: 'made',
      title: MAKER_PERSONAS[top.tool] ?? 'Allrounder*in',
      top: top.tool,
      made,
    };
  }
  const generator = year.formats.find((f) => GENERATOR_PERSONAS[f.format]);
  const title = generator && GENERATOR_PERSONAS[generator.format];
  if (generator && title) return { basis: 'generator', title, format: generator.format };
  return { basis: 'text', title: 'Text-Profi' };
}

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const WEEKDAYS_ADVERB = [
  'montags',
  'dienstags',
  'mittwochs',
  'donnerstags',
  'freitags',
  'samstags',
  'sonntags',
];

const argmax = (values: readonly number[]): number =>
  values.reduce((best, v, i) => (v > (values[best] ?? 0) ? i : best), 0);

const sumAt = (values: readonly number[], indices: readonly number[]): number =>
  indices.reduce((sum, i) => sum + (values[i] ?? 0), 0);

/** Night is 22–5 Uhr, morning 5–9 Uhr; a quarter of the requests makes the habit. */
const HABIT_SHARE = 0.25;
const NIGHT = [22, 23, 0, 1, 2, 3, 4];
const MORNING = [5, 6, 7, 8];
const WEEKEND_SHARE = 0.35;

export function rhythm(
  hours: readonly number[],
  weekdays: readonly number[]
): {
  title: string;
  lead: string;
  peakHour: number;
  peakDay: string;
  /** The evidence for the title, shown as the big figure; `null` for the steady rhythm. */
  habit: { share: number; label: string; hours: readonly number[] } | null;
} {
  const total = hours.reduce((sum, v) => sum + v, 0) || 1;
  const peakHour = argmax(hours);
  const peakDay = argmax(weekdays);
  const night = sumAt(hours, NIGHT) / total;
  const morning = sumAt(hours, MORNING) / total;
  const weekend = sumAt(weekdays, [5, 6]) / total;
  const [title, habit] =
    night >= HABIT_SHARE
      ? [
          'Du bist eine Nachteule',
          { share: night, label: 'deiner Anfragen nach 22 Uhr', hours: NIGHT },
        ]
      : morning >= HABIT_SHARE
        ? [
            'Du bist früh dran',
            { share: morning, label: 'deiner Anfragen vor 9 Uhr', hours: MORNING },
          ]
        : weekend >= WEEKEND_SHARE
          ? [
              'Du machst Politik am Wochenende',
              { share: weekend, label: 'deiner Anfragen am Wochenende', hours: [] },
            ]
          : ['Du hast deinen festen Rhythmus', null];
  return {
    title,
    lead: `Am meisten los war bei dir ${WEEKDAYS_ADVERB[peakDay] ?? ''} gegen ${peakHour} Uhr.`,
    peakHour,
    peakDay: WEEKDAYS[peakDay] ?? '',
    habit,
  };
}

/** The smallest "aktivste … %" the person reaches; `null` below the last tier. */
export function topTier(requests: number, tiers: NonNullable<WrappedPlatform['year']>['tiers']) {
  const reached = [...tiers].sort((a, b) => a.top - b.top).find((t) => requests >= t.minRequests);
  return reached?.top ?? null;
}

export const myTier = ({ me, platform }: GeneralData): number | null =>
  me?.year && platform.year ? topTier(me.year.requests, platform.year.tiers) : null;

export const energyOption = (option: string | number): string => formatEnergy(Number(option));

export function generalShareCard(data: GeneralData): ShareCard {
  const { platform } = data;
  const works = worksTotal(Object.fromEntries(platform.works.map((w) => [w.kind, w.count])));
  const stats = [{ value: formatCount(works), label: 'Werke im Jahr 2026' }];
  if (platform.year) {
    stats.unshift({ value: formatCount(platform.year.requests), label: 'Anfragen 2026' });
    stats.push({ value: formatCount(platform.year.activeUsers), label: 'Menschen dabei' });
  } else if (platform.usage) {
    stats.push(
      { value: formatCount(platform.usage.requests), label: `Anfragen ${SINCE}` },
      { value: formatEnergy(platform.usage.energyWh), label: `Strom ${SINCE}` },
      { value: formatGrams(platform.usage.emissionsG), label: `CO₂ ${SINCE}` }
    );
  }
  return { kicker: 'Grünerator Wrapped 2026', headline: 'Unser Jahr im Grünerator', stats };
}

export function personalShareCard(me: WrappedMe, tier: number | null): ShareCard {
  const stats = [{ value: formatCount(worksTotal(me.works)), label: 'Werke im Jahr 2026' }];
  if (me.year) {
    stats.unshift({ value: formatCount(me.year.requests), label: 'Anfragen 2026' });
    stats.push({ value: persona(me.year).title, label: 'mein Typ' });
    if (tier !== null) stats.push({ value: `Top ${tier} %`, label: 'der Aktivsten' });
  } else if (me.usage) {
    stats.push(
      { value: formatCount(me.usage.requests), label: `Anfragen ${SINCE}` },
      { value: formatCount(me.usage.activeDays), label: `aktive Tage ${SINCE}` }
    );
  }
  return { kicker: 'Mein Grünerator Wrapped 2026', headline: 'Mein Jahr im Grünerator', stats };
}
