import {
  type LandesverbandId,
  type TopicCategory,
  type WrappedIndexResponse,
  type WrappedLv,
} from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { overviewNounCase } from '@gruenerator/shared/notebooks';

import { TOPIC_CONFIG } from '../../monitor/topicConfig';
import { getNotebookById } from '../../notebook/config/notebooksConfig';
import { dayLabel, formatCount, monthLabel } from '../format';
import { type ShareCard } from '../share/share-kit';

import { buildSlidePlan, leadIn, type SlideEntry } from './plan';

export interface LvData {
  lv: WrappedLv;
  /** The other stories on offer, for the outro. */
  stories: WrappedIndexResponse['stories'];
}

const TEMPLATE: readonly SlideEntry<LvData>[] = [
  'intro',
  { when: ({ lv }) => lv.totals.documents > 0, slides: ['intro-dokumente', 'reveal-dokumente'] },
  {
    when: ({ lv }) => lv.monthly.length > 0 && lv.totals.dated > 0,
    slides: [
      ...leadIn<LvData>('quiz-monat', ({ lv }) => lv.quizzes.month !== null, 'intro-verlauf'),
      'reveal-verlauf',
    ],
  },
  {
    when: ({ lv }) => lv.topics.length > 0,
    slides: [
      ...leadIn<LvData>('quiz-thema', ({ lv }) => lv.quizzes.topic !== null, 'intro-themen'),
      'reveal-themen',
    ],
  },
  // Second slide of the topics chapter: no lead-in of its own.
  { when: ({ lv }) => lv.standout !== null, slides: ['info-besonders'] },
  {
    when: ({ lv }) => lv.terms.length > 0,
    slides: [
      ...leadIn<LvData>('quiz-begriff', ({ lv }) => lv.quizzes.term !== null, 'intro-begriffe'),
      'reveal-begriffe',
    ],
  },
  { when: ({ lv }) => lv.persons.length > 0, slides: ['intro-koepfe', 'reveal-koepfe'] },
  {
    when: ({ lv }) => lv.match !== null,
    slides: [
      ...leadIn<LvData>('quiz-match', ({ lv }) => lv.quizzes.match !== null, 'intro-match'),
      'reveal-match',
    ],
  },
  'share',
  'bundestag',
  'outro',
];

export const lvPlan = (data: LvData): string[] => buildSlidePlan(TEMPLATE, data);

/** Regions that take an article: "im Saarland", not "in Saarland". */
const WITH_ARTICLE = new Set(['Saarland']);

/**
 * "in Berlin", "im Saarland": the story speaks of "die Grünen in Berlin",
 * the people, not the organisation's name ("Grüne Berlin"). That is plural,
 * so verbs around it agree in plural.
 */
export function lvPlace(lv: Pick<WrappedLv, 'lvId' | 'name'>): string {
  const region =
    LANDESVERBAENDE.find((entry) => entry.id === lv.lvId)?.title ??
    lv.name.replace(/^Grüne\s+/, '');
  return `${WITH_ARTICLE.has(region) ? 'im' : 'in'} ${region}`;
}

export const topicName = (topic: TopicCategory): string => TOPIC_CONFIG[topic].name;

export const monthOption = (option: string | number): string => monthLabel(String(option));
export const topicOption = (option: string | number): string =>
  option in TOPIC_CONFIG ? topicName(option as TopicCategory) : String(option);
/** Quiz option of the match: a Landesverband id, shown as its region ("Hessen"). */
const DECK_SIZE = 4;

/**
 * The cards of the match reveal, the match last. With a quiz they are its
 * options, so the reveal swipes away the wrong answers; without one, other
 * Landesverbände with a story fill the deck.
 */
export function matchDeck({ lv, stories }: LvData, match: LandesverbandId): LandesverbandId[] {
  const quiz = lv.quizzes.match;
  const candidates: string[] =
    quiz?.kind === 'pick' ? quiz.options : stories.map((story) => story.lvId);
  const others = candidates
    .flatMap((id) => LANDESVERBAENDE.filter((entry) => entry.id === id).map((entry) => entry.id))
    .filter((id) => id !== match && id !== lv.lvId);
  return [...new Set(others)].slice(0, DECK_SIZE - 1).concat(match);
}

export const lvOption = (option: string | number): string =>
  LANDESVERBAENDE.find((entry) => entry.id === option)?.title ?? String(option);
export const wordOption = (option: string | number): string => overviewNounCase(String(option));

/** Path of the notebook overview of this Landesverband, or `null` without a notebook. */
export function lvNotebookPath(lvId: string): string | null {
  const notebookId = LANDESVERBAENDE.find((lv) => lv.id === lvId)?.notebookId;
  const notebook = notebookId ? getNotebookById(notebookId) : undefined;
  return notebook ? `${notebook.path}/uebersicht` : null;
}

/** The story built from gruene.at plus the Grüner Klub's motions in the Nationalrat. */
export const KLUB_STORY_LV: LandesverbandId = 'oesterreich';

export function lvShareCard(lv: WrappedLv): ShareCard {
  const stats = [
    {
      value: formatCount(lv.totals.documents),
      label:
        lv.lvId === KLUB_STORY_LV ? 'Anträge & Veröffentlichungen 2026' : 'Veröffentlichungen 2026',
    },
  ];
  if (lv.strongestMonth) {
    stats.push({ value: monthLabel(lv.strongestMonth.month), label: 'stärkster Monat' });
  }
  if (lv.topics[0]) stats.push({ value: topicName(lv.topics[0].topic), label: 'Thema Nummer 1' });
  if (lv.busiestDay) stats.push({ value: dayLabel(lv.busiestDay.day), label: 'aktivster Tag' });
  return { kicker: 'Grünerator Wrapped 2026', headline: lv.name, stats };
}
