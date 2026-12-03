/**
 * The Wrapped story of one Landesverband, from the head chunks of its notebook
 * inside the edition window.
 *
 * Topics, people and words come from the notebook overview's own
 * rules (`aggregateOverview`, `signatureTerms`) — the story must not contradict
 * the overview page it links to. What the overview does not need (months of
 * one fixed year, the busiest day, party vs. Fraktion) is reduced here.
 */
import {
  WRAPPED_EDITION,
  type LandesverbandId,
  type TopicCategory,
  type WrappedLv,
  type WrappedOmitSection,
} from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';

import {
  aggregateOverview,
  regionTerms,
  topicTermFilter,
  type HeadDoc,
} from '../notebook/notebookOverviewService.js';

import { pickLeaderQuiz } from './quiz.js';

/** Below this many day-precise documents a year in review is mostly noise. */
export const MIN_DATED_DOCUMENTS = 30;
const TOP_TOPICS = 5;
const TOP_PERSONS = 5;
/** NER spans seen once or twice are as often noise as people. */
const MIN_PERSON_DOCUMENTS = 3;
/** A standout topic has to be this far (share points) above the all-LV share. */
const STANDOUT_MIN_GAP = 0.02;
const STANDOUT_MIN_DOCUMENTS = 5;

export function editionMonths(): string[] {
  const months: string[] = [];
  const [fromYear, fromMonth] = WRAPPED_EDITION.from.split('-').map(Number);
  const [toYear, toMonth] = WRAPPED_EDITION.to.split('-').map(Number);
  for (let y = fromYear ?? 0, m = fromMonth ?? 1; y < (toYear ?? 0) || m < (toMonth ?? 1);) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return months;
}

export interface LvWrappedInput {
  lvId: LandesverbandId;
  name: string;
  /** Head chunks of this LV inside the window (the scroll already applied it). */
  docs: HeadDoc[];
  /** Every LV's windowed head chunks, for the signature words; `null` outside the LV collection. */
  allLvDocs: HeadDoc[] | null;
  baseline: Map<TopicCategory, number> | null;
  computedAt: Date;
}

export interface LvWrappedResult {
  payload: WrappedLv | null;
  documents: number;
  dated: number;
  /** Share of every topic the LV wrote about, for the match (not stored). */
  topicShares?: Map<TopicCategory, number>;
  /** Documents per content word (names, region, roles filtered), for the match (not stored). */
  wordCounts?: Map<string, number>;
}

/**
 * The region's own words: from the notebook name and from the registry title,
 * because some names are short ("Grüne NRW" knows "nrw", not "nordrhein-westfalen").
 */
export function lvRegionTerms(lvId: LandesverbandId, name: string): Set<string> {
  const title = LANDESVERBAENDE.find((lv) => lv.id === lvId)?.title;
  return new Set([...regionTerms(name), ...(title ? regionTerms(title) : [])]);
}

/** In how many documents each content word occurs. */
function contentWordCounts(docs: HeadDoc[], region: ReadonlySet<string>): Map<string, number> {
  const isContent = topicTermFilter(docs, region);
  const counts = new Map<string, number>();
  for (const doc of docs) {
    for (const word of new Set(doc.keywords)) {
      if (isContent(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return counts;
}

/** The busiest of a map's entries, earliest key on ties; `null` when empty. */
function busiest(counts: Map<string, number>): { key: string; count: number } | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
    if (!best || count > best.count) best = { key, count };
  }
  return best;
}

export function buildLvWrapped(input: LvWrappedInput): LvWrappedResult {
  const { docs } = input;
  const months = editionMonths();
  const monthCounts = new Map<string, number>(months.map((m) => [m, 0]));
  const dayCounts = new Map<string, number>();
  let dated = 0;
  let party = 0;
  let fraktion = 0;

  for (const doc of docs) {
    if (doc.sourceType === 'fraktion') fraktion++;
    else if (doc.sourceType === 'landesverband') party++;
    // A year-only date is a guess (15 June): it counts, but not in any month.
    if (!doc.publishedAt || doc.datePrecision === 'year') continue;
    // Keys as written in the payload, like the overview: no UTC shift at midnight.
    const month = doc.publishedAt.slice(0, 7);
    if (!monthCounts.has(month)) continue;
    dated++;
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    const day = doc.publishedAt.slice(0, 10);
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }

  if (dated < MIN_DATED_DOCUMENTS) return { payload: null, documents: docs.length, dated };

  const region = lvRegionTerms(input.lvId, input.name);
  const signature = input.allLvDocs ? { lvDocs: input.allLvDocs, region } : null;
  const overview = aggregateOverview(docs, input.computedAt, input.baseline, signature);

  const topics = overview.topics.slice(0, TOP_TOPICS).map((t) => ({
    topic: t.topic,
    count: t.count,
    share: t.share,
    baselineShare: t.baselineShare,
  }));
  let standout: WrappedLv['standout'] = null;
  for (const t of overview.topics) {
    if (t.baselineShare === null || t.count < STANDOUT_MIN_DOCUMENTS) continue;
    const gap = t.share - t.baselineShare;
    if (gap < STANDOUT_MIN_GAP) continue;
    if (!standout || gap > standout.share - standout.baselineShare) {
      standout = { topic: t.topic, share: t.share, baselineShare: t.baselineShare };
    }
  }

  const strongest = busiest(monthCounts);
  const day = busiest(dayCounts);
  const monthly = months.map((month) => ({ month, count: monthCounts.get(month) ?? 0 }));
  const seed = `${WRAPPED_EDITION.id}:${input.lvId}`;

  return {
    documents: docs.length,
    dated,
    payload: {
      edition: WRAPPED_EDITION.id,
      computedAt: input.computedAt.toISOString(),
      lvId: input.lvId,
      name: input.name,
      totals: { documents: docs.length, dated, party, fraktion },
      monthly,
      strongestMonth: strongest ? { month: strongest.key, count: strongest.count } : null,
      busiestDay: day && day.count >= 2 ? { day: day.key, count: day.count } : null,
      topics,
      standout,
      terms: overview.terms?.signature ?? [],
      persons: overview.persons
        .filter((p) => p.count >= MIN_PERSON_DOCUMENTS)
        .slice(0, TOP_PERSONS)
        .map(({ person, count }) => ({ person, count })),
      quizzes: {
        month: pickLeaderQuiz(
          [...monthly]
            .sort((a, b) => b.count - a.count)
            .map((m) => ({ value: m.month, count: m.count })),
          `${seed}:month`
        ),
        topic: pickLeaderQuiz(
          overview.topics.map((t) => ({ value: t.topic, count: t.count })),
          `${seed}:topic`
        ),
        // Need the other LVs' stories; filled in once all are built.
        term: null,
        match: null,
      },
      match: null,
    },
    topicShares: new Map(overview.topics.map((t) => [t.topic, t.share])),
    wordCounts: contentWordCounts(docs, region),
  };
}

/** Blank one section of a computed story (`omit`), together with its quiz. */
export function omitSection(payload: WrappedLv, section: WrappedOmitSection): WrappedLv {
  switch (section) {
    case 'persons':
      return { ...payload, persons: [] };
    case 'terms':
      return { ...payload, terms: [], quizzes: { ...payload.quizzes, term: null } };
    case 'topics':
      return {
        ...payload,
        topics: [],
        standout: null,
        match: null,
        quizzes: { ...payload.quizzes, topic: null, match: null },
      };
  }
}
