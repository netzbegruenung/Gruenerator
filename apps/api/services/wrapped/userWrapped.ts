/**
 * "Dein Jahr": one person's numbers for the edition, computed on request and
 * never stored. Works are counted by Europe/Berlin day from the content
 * tables; requests over the whole year from chat messages and text
 * generations (yearActivity.ts); energy by UTC day from `user_usage_daily`,
 * which starts at `usageFrom`. The sources are never put on one time axis.
 */
import { WRAPPED_EDITION, type WrappedMe } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { firstNameOf } from '../briefing/collectInputs.js';
import { computeUserActivityWindow } from '../usage/userActivityStats.js';
import { computeUserUsage } from '../usage/userUsageStats.js';

import { pickLeaderQuiz } from './quiz.js';
import { loadMemberSince, loadUserToolRows, loadUserYearRows } from './yearActivity.js';
import { summarizeUserYear } from './yearStats.js';

const TOP_FEATURES = 5;

export async function computeUserWrapped(userId: string): Promise<WrappedMe> {
  const [works, usage, firstName, yearRows, memberSince, toolRows] = await Promise.all([
    computeUserActivityWindow(userId, { from: WRAPPED_EDITION.from, to: WRAPPED_EDITION.to }),
    computeUserUsage(userId, { from: WRAPPED_EDITION.usageFrom, to: WRAPPED_EDITION.to }),
    loadFirstName(userId),
    loadUserYearRows(userId),
    loadMemberSince(userId),
    loadUserToolRows(userId),
  ]);

  const year = summarizeUserYear(yearRows, memberSince, toolRows);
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
    firstName,
    works,
    year,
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
    // "Was hast du 2026 am häufigsten gemacht?" — over the whole year, not the energy window.
    quiz: pickLeaderQuiz(
      (year?.formats ?? [])
        .filter((f) => f.format !== 'other')
        .map((f) => ({ value: f.format, count: f.count })),
      `${WRAPPED_EDITION.id}:${userId}`
    ),
  };
}

async function loadFirstName(userId: string): Promise<string | null> {
  const rows = (await getPostgresInstance().query(
    'SELECT first_name, display_name FROM profiles WHERE id = $1',
    [userId]
  )) as Array<{ first_name: string | null; display_name: string | null }>;
  const row = rows[0];
  return row ? firstNameOf(row.first_name, row.display_name) : null;
}
