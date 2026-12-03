/**
 * "Dein Jahr": one person's numbers for the edition, computed on request and
 * never stored. Works are counted by Europe/Berlin day from the content
 * tables; usage by UTC day from `user_usage_daily`, which starts at
 * `usageFrom`. The two are only ever shown as sums, never on one time axis.
 */
import { WRAPPED_EDITION, type WrappedMe } from '@gruenerator/contracts';

import { computeUserActivityWindow } from '../usage/userActivityStats.js';
import { computeUserUsage } from '../usage/userUsageStats.js';

import { pickLeaderQuiz } from './quiz.js';

const TOP_FEATURES = 5;

export async function computeUserWrapped(userId: string): Promise<WrappedMe> {
  const [works, usage] = await Promise.all([
    computeUserActivityWindow(userId, { from: WRAPPED_EDITION.from, to: WRAPPED_EDITION.to }),
    computeUserUsage(userId, { from: WRAPPED_EDITION.usageFrom, to: WRAPPED_EDITION.to }),
  ]);

  const byFeature = usage.byFeature
    .filter((f) => f.requests > 0)
    .map((f) => ({ feature: f.feature, requests: f.requests }))
    .sort((a, b) => b.requests - a.requests);

  let busiestDay: { day: string; requests: number } | null = null;
  for (const entry of usage.daily) {
    if (!busiestDay || entry.requests > busiestDay.requests) {
      busiestDay = { day: entry.day, requests: entry.requests };
    }
  }

  return {
    edition: WRAPPED_EDITION.id,
    works,
    usage:
      usage.totals.requests > 0
        ? {
            since: WRAPPED_EDITION.usageFrom,
            requests: usage.totals.requests,
            activeDays: usage.daily.filter((d) => d.requests > 0).length,
            busiestDay,
            byFeature: byFeature.slice(0, TOP_FEATURES),
            energyWh: usage.footprint.energy_wh,
            emissionsG: usage.footprint.emissions_g,
          }
        : null,
    quiz: pickLeaderQuiz(
      byFeature
        .filter((f) => f.feature !== 'other')
        .map((f) => ({ value: f.feature, count: f.requests })),
      `${WRAPPED_EDITION.id}:${userId}`
    ),
  };
}
