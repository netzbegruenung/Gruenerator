/**
 * The platform story: what everyone created in the edition window, and the
 * requests over the whole year (yearActivity.ts), and the Transparenz numbers
 * since usage recording began (`usageFrom`).
 *
 * Both sources apply their own group threshold; on top of that a work kind
 * smaller than MIN_GROUP_SIZE is left out — a count of two podcasts says more
 * about two people than about the platform.
 */
import { WRAPPED_EDITION, type AdminStatsKind, type WrappedPlatform } from '@gruenerator/contracts';

import { computeAdminStats } from '../usage/adminContentStats.js';
import { computePlatformUsageStats, MIN_GROUP_SIZE } from '../usage/platformUsageStats.js';

import { creationQuiz, estimateQuiz, pickLeaderQuiz } from './quiz.js';
import { loadPlatformToolRows, loadPlatformYearRows } from './yearActivity.js';
import { extrapolateFootprint, summarizePlatformYear } from './yearStats.js';

/** Not something anyone "created": people, and Agents (closed for new ones since 21.11.2026). */
const NOT_WORKS: ReadonlySet<AdminStatsKind> = new Set([
  'active_users',
  'signups',
  'mcp_connections',
  'mcp_signups',
  'agents',
]);

/** The edition's last day, inclusive — the form `computeAdminStats` takes. */
function lastDay(): string {
  const d = new Date(`${WRAPPED_EDITION.to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function computePlatformWrapped(computedAt: Date): Promise<WrappedPlatform> {
  const [content, usage, yearRows, toolRows] = await Promise.all([
    computeAdminStats({
      from: WRAPPED_EDITION.from,
      to: lastDay(),
      bucket: 'month',
      locale: 'all',
    }),
    computePlatformUsageStats(0, null, null, {
      from: WRAPPED_EDITION.usageFrom,
      to: WRAPPED_EDITION.to,
    }),
    loadPlatformYearRows(),
    loadPlatformToolRows(),
  ]);
  const summary = summarizePlatformYear(yearRows, toolRows);
  const year = summary && {
    ...summary,
    footprint: usage.sufficient_data
      ? extrapolateFootprint(
          summary.monthly,
          { energyWh: usage.footprint.energy_wh, emissionsG: usage.footprint.emissions_g },
          WRAPPED_EDITION.usageFrom
        )
      : null,
  };

  const works = content.live
    .filter((series) => !NOT_WORKS.has(series.kind))
    .map((series) => ({
      kind: series.kind,
      count: series.points.reduce((sum, p) => sum + (p.total ?? 0), 0),
    }))
    .filter((w) => w.count >= MIN_GROUP_SIZE)
    .sort((a, b) => b.count - a.count);

  const byFeature = usage.sufficient_data
    ? usage.byFeature
        .filter((f) => f.requests > 0)
        .map((f) => ({ feature: f.feature, requests: f.requests }))
        .sort((a, b) => b.requests - a.requests)
    : [];

  const seed = `${WRAPPED_EDITION.id}:platform`;
  return {
    edition: WRAPPED_EDITION.id,
    computedAt: computedAt.toISOString(),
    works,
    year,
    usage: usage.sufficient_data
      ? {
          since: WRAPPED_EDITION.usageFrom,
          activeUsers: usage.active_users,
          requests: usage.totals.requests,
          images: usage.totals.images,
          transcriptions: usage.totals.transcriptions,
          searches: usage.totals.searches,
          byFeature,
          energyWh: usage.footprint.energy_wh,
          emissionsG: usage.footprint.emissions_g,
          measuredShare: usage.footprint.measured_share,
        }
      : null,
    quizzes: {
      feature: pickLeaderQuiz(
        byFeature
          .filter((f) => f.feature !== 'other')
          .map((f) => ({ value: f.feature, count: f.requests })),
        `${seed}:feature`
      ),
      // About the year when it could be extrapolated, else about the usage window.
      energy: usage.sufficient_data
        ? estimateQuiz(year?.footprint?.energyWh ?? usage.footprint.energy_wh, `${seed}:energy`)
        : null,
      // Nearly everything went through the chat, so "Chat" won every format quiz.
      format: null,
      tool: creationQuiz(year?.tools ?? [], `${seed}:tool`),
    },
  };
}
