/**
 * Which Landesverband writes most like this one?
 *
 * Ranked by topics: each LV's share per topic minus the share across all
 * Landesverbände, compared as a cosine. Raw shares would hand every LV the
 * same twin (climate leads almost everywhere); the deviations say which way
 * an LV leans.
 *
 * Words explain the match but do not rank it. Measured on the 2026 data
 * (Jan–Nov), word similarity barely spreads (sd 0.07 against 0.35 for
 * topics) and rests on three to six documents per word; small LVs do not
 * even fill a top 50. Weighted equally after scaling, it produced pairs like
 * Hessen–Bayern and NRW–Brandenburg on "anschlag" (3 and 3 documents).
 *
 * The words shown are content words (the overview's filter: no names, region,
 * roles) that at least MIN_WORD_LVS Landesverbände use — local words
 * ("Senat", "Cottbus") cannot be shared — and that both use clearly more
 * often than the others. Generic ones ("wahl") may appear; filtering by topic
 * spread also dropped "Antisemitismus" and "Demokratie".
 *
 * The match is one-sided: Berlin's twin need not pick Berlin back.
 */
import { type LandesverbandId, type TopicCategory, type WrappedLv } from '@gruenerator/contracts';

import { pickLeaderQuiz } from './quiz.js';

export interface LvProfile {
  lvId: LandesverbandId;
  name: string;
  /** Share per topic among the LV's classified documents; absent = 0. */
  shares: ReadonlyMap<TopicCategory, number>;
  /** Documents per content word. */
  words: ReadonlyMap<string, number>;
  /** Documents of the LV, the base of the word rates. */
  documents: number;
}

const MAX_SHARED_TOPICS = 3;
const MAX_SHARED_WORDS = 3;
/** A word can be shared only when this many LVs use it (in at least two documents each). */
const MIN_WORD_LVS = 4;
/** …and each side of the pair has it in at least this many documents. */
const MIN_WORD_DOCS = 4;
/** …and both use it at least this much more often than all other LVs. */
const SHARED_WORD_LIFT = 1.6;

function cosine(a: ReadonlyMap<TopicCategory, number>, b: ReadonlyMap<TopicCategory, number>) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [topic, x] of a) {
    const y = b.get(topic) ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  return normA > 0 && normB > 0 ? dot / Math.sqrt(normA * normB) : 0;
}

function topicLeaning(
  shares: ReadonlyMap<TopicCategory, number>,
  baseline: ReadonlyMap<TopicCategory, number>
): Map<TopicCategory, number> {
  const topics = new Set([...baseline.keys(), ...shares.keys()]);
  return new Map([...topics].map((t) => [t, (shares.get(t) ?? 0) - (baseline.get(t) ?? 0)]));
}

/** log(rate in this LV / rate in all other LVs) for every word enough LVs use. */
function wordLifts(profiles: readonly LvProfile[]): Map<LandesverbandId, Map<string, number>> {
  const spread = new Map<string, number>();
  const total = new Map<string, number>();
  let documents = 0;
  for (const p of profiles) {
    documents += p.documents;
    for (const [word, n] of p.words) {
      total.set(word, (total.get(word) ?? 0) + n);
      if (n >= 2) spread.set(word, (spread.get(word) ?? 0) + 1);
    }
  }
  const vocabulary = [...spread].filter(([, lvs]) => lvs >= MIN_WORD_LVS).map(([word]) => word);
  return new Map(
    profiles.map((p) => {
      const rest = Math.max(documents - p.documents, 1);
      const lifts = new Map<string, number>();
      for (const word of vocabulary) {
        const here = p.words.get(word) ?? 0;
        const there = (total.get(word) ?? 0) - here;
        // +0.5 keeps an unseen word finite on either side.
        lifts.set(word, Math.log((here + 0.5) / p.documents / ((there + 0.5) / rest)));
      }
      return [p.lvId, lifts];
    })
  );
}

export interface LvMatchResult {
  match: WrappedLv['match'];
  quiz: WrappedLv['quizzes']['match'];
}

/**
 * The best match of every profile among the others. `null` when nobody leans
 * the same way (similarity ≤ 0 or no topic both are above average on).
 */
export function findLvMatches(
  profiles: readonly LvProfile[],
  baseline: ReadonlyMap<TopicCategory, number>,
  seed: string
): Map<LandesverbandId, LvMatchResult> {
  const leaning = new Map(profiles.map((p) => [p.lvId, topicLeaning(p.shares, baseline)]));
  const lifts = wordLifts(profiles);
  const minLift = Math.log(SHARED_WORD_LIFT);
  const results = new Map<LandesverbandId, LvMatchResult>();

  for (const profile of profiles) {
    const own = leaning.get(profile.lvId) ?? new Map<TopicCategory, number>();
    const ranked = profiles
      .filter((other) => other.lvId !== profile.lvId)
      .map((other) => ({
        other,
        similarity: cosine(own, leaning.get(other.lvId) ?? new Map<TopicCategory, number>()),
      }))
      .sort((a, b) => b.similarity - a.similarity || a.other.lvId.localeCompare(b.other.lvId));

    const best = ranked[0];
    const theirs = best ? leaning.get(best.other.lvId) : null;
    const shared =
      best && theirs && best.similarity > 0
        ? [...own]
            .filter(([topic, dev]) => dev > 0 && (theirs.get(topic) ?? 0) > 0)
            .sort(([a, x], [b, y]) => y * (theirs.get(b) ?? 0) - x * (theirs.get(a) ?? 0))
            .slice(0, MAX_SHARED_TOPICS)
            .map(([topic]) => topic)
        : [];

    if (!best || shared.length === 0) {
      results.set(profile.lvId, { match: null, quiz: null });
      continue;
    }

    const ownLift = lifts.get(profile.lvId) ?? new Map<string, number>();
    const theirLift = lifts.get(best.other.lvId) ?? new Map<string, number>();
    const both = (word: string) => Math.min(ownLift.get(word) ?? 0, theirLift.get(word) ?? 0);
    const words = [...ownLift.keys()]
      .filter(
        (word) =>
          both(word) >= minLift &&
          (profile.words.get(word) ?? 0) >= MIN_WORD_DOCS &&
          (best.other.words.get(word) ?? 0) >= MIN_WORD_DOCS
      )
      .sort((a, b) => both(b) - both(a) || a.localeCompare(b))
      .slice(0, MAX_SHARED_WORDS);

    results.set(profile.lvId, {
      match: {
        lvId: best.other.lvId,
        name: best.other.name,
        similarity: Math.round(best.similarity * 1000) / 1000,
        shared,
        words,
      },
      // Only positive similarities can show a clear lead (ratio rule).
      quiz: pickLeaderQuiz(
        ranked
          .filter((r) => r.similarity > 0)
          .map((r) => ({ value: r.other.lvId, count: r.similarity })),
        `${seed}:${profile.lvId}:match`
      ),
    });
  }
  return results;
}
