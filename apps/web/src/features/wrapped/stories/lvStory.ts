import {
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

import { buildSlidePlan, type SlideEntry } from './plan';

export interface LvData {
  lv: WrappedLv;
  /** The other stories on offer, for the outro. */
  stories: WrappedIndexResponse['stories'];
}

const TEMPLATE: readonly SlideEntry<LvData>[] = [
  'intro',
  { when: ({ lv }) => lv.totals.documents > 0, slides: ['reveal-dokumente'] },
  {
    when: ({ lv }) => lv.monthly.length > 0 && lv.totals.dated > 0,
    slides: [
      { when: ({ lv }) => lv.quizzes.month !== null, slides: ['quiz-monat'] },
      'reveal-verlauf',
    ],
  },
  {
    when: ({ lv }) => lv.topics.length > 0,
    slides: [
      { when: ({ lv }) => lv.quizzes.topic !== null, slides: ['quiz-thema'] },
      'reveal-themen',
    ],
  },
  { when: ({ lv }) => lv.standout !== null, slides: ['info-besonders'] },
  {
    when: ({ lv }) => lv.terms.length > 0,
    slides: [
      { when: ({ lv }) => lv.quizzes.term !== null, slides: ['quiz-begriff'] },
      'reveal-begriffe',
    ],
  },
  { when: ({ lv }) => lv.persons.length > 0, slides: ['reveal-koepfe'] },
  { when: ({ lv }) => lv.formats.length > 0, slides: ['reveal-formate'] },
  'share',
  'outro',
];

export const lvPlan = (data: LvData): string[] => buildSlidePlan(TEMPLATE, data);

export const topicName = (topic: TopicCategory): string => TOPIC_CONFIG[topic].name;

export const monthOption = (option: string | number): string => monthLabel(String(option));
export const topicOption = (option: string | number): string =>
  option in TOPIC_CONFIG ? topicName(option as TopicCategory) : String(option);
export const wordOption = (option: string | number): string => overviewNounCase(String(option));

/** Path of the notebook overview of this Landesverband, or `null` without a notebook. */
export function lvNotebookPath(lvId: string): string | null {
  const notebookId = LANDESVERBAENDE.find((lv) => lv.id === lvId)?.notebookId;
  const notebook = notebookId ? getNotebookById(notebookId) : undefined;
  return notebook ? `${notebook.path}/uebersicht` : null;
}

export function lvShareCard(lv: WrappedLv): ShareCard {
  const stats = [{ value: formatCount(lv.totals.documents), label: 'Dokumente 2026' }];
  if (lv.strongestMonth) {
    stats.push({ value: monthLabel(lv.strongestMonth.month), label: 'stärkster Monat' });
  }
  if (lv.topics[0]) stats.push({ value: topicName(lv.topics[0].topic), label: 'Thema Nummer 1' });
  if (lv.busiestDay) stats.push({ value: dayLabel(lv.busiestDay.day), label: 'aktivster Tag' });
  return { kicker: 'Grünerator Wrapped 2026', headline: lv.name, stats };
}
