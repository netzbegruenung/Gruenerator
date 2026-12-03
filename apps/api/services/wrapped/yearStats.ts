/**
 * Folds the rows of yearActivity.ts into the year figures of the platform
 * story and of "Dein Jahr". Pure functions.
 */
import {
  type WrappedChatTool,
  type WrappedFormat,
  type WrappedMe,
  type WrappedPlatform,
} from '@gruenerator/contracts';

import { MIN_GROUP_SIZE } from '../usage/platformUsageStats.js';

import { editionMonths } from './lvWrapped.js';
import { roundSignificant } from './quiz.js';
import {
  chatToolsOf,
  formatOf,
  isChatFormat,
  type ChatToolRow,
  type PlatformYearRow,
  type UserYearRow,
} from './yearActivity.js';

/** "Du gehörst zu den aktivsten … %" — the tiers a person can land in. */
const TIERS = [1, 5, 10, 25, 50] as const;

function sortedFormats(counts: Map<WrappedFormat, number>, min: number) {
  return [...counts]
    .filter(([, count]) => count >= min)
    .map(([format, count]) => ({ format, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Chat turns per kind, most first. `minPeople` drops kinds fewer people used
 * (the platform story's group threshold); rows without an owner count as one person.
 */
export function summarizeChatTools(
  rows: ChatToolRow[],
  minPeople: number
): Array<{ tool: WrappedChatTool; count: number }> {
  const counts = new Map<WrappedChatTool, number>();
  const people = new Map<WrappedChatTool, Set<string>>();
  for (const row of rows) {
    for (const tool of chatToolsOf(row.keys)) {
      counts.set(tool, (counts.get(tool) ?? 0) + row.n);
      const seen = people.get(tool) ?? new Set<string>();
      seen.add(row.owner ?? '');
      people.set(tool, seen);
    }
  }
  return [...counts]
    .filter(([tool]) => (people.get(tool)?.size ?? 0) >= minPeople)
    .map(([tool, count]) => ({ tool, count }))
    .sort((a, b) => b.count - a.count);
}

export function summarizePlatformYear(
  rows: PlatformYearRow[],
  toolRows: ChatToolRow[]
): WrappedPlatform['year'] {
  const monthly = new Map(editionMonths().map((m) => [m, { month: m, chat: 0, generators: 0 }]));
  const formats = new Map<WrappedFormat, number>();
  const perOwner = new Map<string, number>();
  let requests = 0;

  for (const row of rows) {
    requests += row.n;
    const month = monthly.get(row.month);
    if (month) {
      if (isChatFormat(row.source)) month.chat += row.n;
      else month.generators += row.n;
    }
    const format = formatOf(row.source);
    formats.set(format, (formats.get(format) ?? 0) + row.n);
    if (row.owner) perOwner.set(row.owner, (perOwner.get(row.owner) ?? 0) + row.n);
  }

  const counts = [...perOwner.values()].sort((a, b) => b - a);
  if (counts.length < MIN_GROUP_SIZE) return null;

  const tiers = TIERS.flatMap((top) => {
    const people = Math.ceil((counts.length * top) / 100);
    const minRequests = counts[people - 1];
    return people >= MIN_GROUP_SIZE && minRequests !== undefined ? [{ top, minRequests }] : [];
  });

  return {
    requests,
    activeUsers: counts.length,
    monthly: [...monthly.values()],
    formats: sortedFormats(formats, MIN_GROUP_SIZE),
    tools: summarizeChatTools(toolRows, MIN_GROUP_SIZE),
    tiers,
    footprint: null,
  };
}

/**
 * Scales the measured footprint of `from..to` up to the whole edition by
 * requests. The start month counts with the share of its days inside the
 * window, because the year is only counted per month.
 */
export function extrapolateFootprint(
  monthly: ReadonlyArray<{ month: string; chat: number; generators: number }>,
  measured: { energyWh: number; emissionsG: number },
  from: string
): { energyWh: number; emissionsG: number } | null {
  const startMonth = from.slice(0, 7);
  const startDay = Number(from.slice(8, 10));
  const [y, m] = startMonth.split('-').map(Number);
  const daysInStart = new Date(Date.UTC(y ?? 0, m ?? 0, 0)).getUTCDate();
  let total = 0;
  let inWindow = 0;
  for (const month of monthly) {
    const n = month.chat + month.generators;
    total += n;
    if (month.month > startMonth) inWindow += n;
    else if (month.month === startMonth)
      inWindow += (n * (daysInStart - startDay + 1)) / daysInStart;
  }
  if (!(inWindow > 0) || !(measured.energyWh > 0)) return null;
  const factor = total / inWindow;
  return {
    energyWh: roundSignificant(measured.energyWh * factor),
    emissionsG: roundSignificant(measured.emissionsG * factor),
  };
}

/** Days are "YYYY-MM-DD"; Monday is 0. */
const weekdayOf = (day: string): number => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

const nextDay = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export function summarizeUserYear(
  rows: UserYearRow[],
  memberSince: string | null,
  toolRows: ChatToolRow[]
): WrappedMe['year'] {
  if (rows.length === 0) return null;

  const hours = Array.from({ length: 24 }, () => 0);
  const weekdays = Array.from({ length: 7 }, () => 0);
  const perDay = new Map<string, number>();
  const perMonth = new Map<string, number>();
  const formats = new Map<WrappedFormat, number>();
  let requests = 0;

  for (const row of rows) {
    requests += row.n;
    hours[row.hour] = (hours[row.hour] ?? 0) + row.n;
    weekdays[weekdayOf(row.day)] = (weekdays[weekdayOf(row.day)] ?? 0) + row.n;
    perDay.set(row.day, (perDay.get(row.day) ?? 0) + row.n);
    const month = row.day.slice(0, 7);
    perMonth.set(month, (perMonth.get(month) ?? 0) + row.n);
    const format = formatOf(row.source);
    formats.set(format, (formats.get(format) ?? 0) + row.n);
  }

  let strongestMonth: { month: string; requests: number } | null = null;
  for (const [month, n] of perMonth) {
    if (!strongestMonth || n > strongestMonth.requests) strongestMonth = { month, requests: n };
  }

  type Streak = { days: number; start: string; end: string };
  let longestStreak: Streak | null = null;
  let current: Streak | null = null;
  for (const day of [...perDay.keys()].sort()) {
    const continues: boolean = current !== null && nextDay(current.end) === day;
    current =
      continues && current
        ? { days: current.days + 1, start: current.start, end: day }
        : { days: 1, start: day, end: day };
    if (!longestStreak || current.days > longestStreak.days) longestStreak = current;
  }

  return {
    requests,
    memberSince,
    activeDays: perDay.size,
    strongestMonth,
    longestStreak,
    hours,
    weekdays,
    formats: sortedFormats(formats, 1),
    tools: summarizeChatTools(toolRows, 1),
  };
}
