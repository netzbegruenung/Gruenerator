/**
 * Which Landesverband writes most like this one? Compared on topic profiles,
 * but not on raw shares: climate leads almost everywhere, so raw shares would
 * hand every LV the same twin. Each profile is the LV's share per topic
 * minus the share across all Landesverbände; two LVs match when they lean
 * the same way, measured as the cosine of those deviations.
 *
 * The match is one-sided (Berlin's twin need not pick Berlin back) and comes
 * with the topics both lean towards, which is what the slide says.
 */
import { type LandesverbandId, type TopicCategory, type WrappedLv } from '@gruenerator/contracts';

import { pickLeaderQuiz } from './quiz.js';

export interface TopicProfile {
  lvId: LandesverbandId;
  name: string;
  /** Share per topic among the LV's classified documents; absent = 0. */
  shares: ReadonlyMap<TopicCategory, number>;
}

const MAX_SHARED_TOPICS = 3;

function deviations(
  shares: ReadonlyMap<TopicCategory, number>,
  baseline: ReadonlyMap<TopicCategory, number>
): Map<TopicCategory, number> {
  const topics = new Set([...baseline.keys(), ...shares.keys()]);
  return new Map([...topics].map((t) => [t, (shares.get(t) ?? 0) - (baseline.get(t) ?? 0)]));
}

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

export interface LvMatchResult {
  match: WrappedLv['match'];
  quiz: WrappedLv['quizzes']['match'];
}

/**
 * The best match of every profile among the others. `null` when no other LV
 * leans the same way (similarity ≤ 0 or no topic both are above average on).
 */
export function findLvMatches(
  profiles: readonly TopicProfile[],
  baseline: ReadonlyMap<TopicCategory, number>,
  seed: string
): Map<LandesverbandId, LvMatchResult> {
  const leaning = new Map(profiles.map((p) => [p.lvId, deviations(p.shares, baseline)]));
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
    results.set(profile.lvId, {
      match: {
        lvId: best.other.lvId,
        name: best.other.name,
        similarity: Math.round(best.similarity * 1000) / 1000,
        shared,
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
