import { type SchedulePollOption } from '@gruenerator/contracts';

/** From this many times on, a day is split at noon. */
const SPLIT_FROM = 12;
/** Up to this many days need no calendar weeks. */
const DAYS_WITHOUT_WEEKS = 5;

export interface PollDay {
  day: string;
  options: SchedulePollOption[];
  /** „KW 2“ on the first day of each week, null on the others. */
  week: string | null;
  /** The same options in order; only a long day has more than one part. */
  parts: { label: string | null; options: SchedulePollOption[] }[];
}

/** ISO 8601: the week that holds the Thursday. */
export function isoWeek(day: string): number {
  const thursday = new Date(`${day}T00:00:00Z`);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - yearStart) / (7 * 24 * 60 * 60 * 1000)) + 1;
}

function splitAtNoon(options: SchedulePollOption[]): PollDay['parts'] {
  const wholeDay = options.filter((o) => !o.startTime);
  const morning = options.filter((o) => o.startTime && o.startTime < '12:00');
  const later = options.filter((o) => o.startTime && o.startTime >= '12:00');
  if (options.length < SPLIT_FROM || morning.length === 0 || later.length === 0) {
    return [{ label: null, options }];
  }
  return [
    ...(wholeDay.length > 0 ? [{ label: null, options: wholeDay }] : []),
    { label: 'Vormittag', options: morning },
    { label: 'Ab Mittag', options: later },
  ];
}

/** The dates by day; they come in order from the server. */
export function groupByDay(options: readonly SchedulePollOption[]): PollDay[] {
  const days = new Map<string, SchedulePollOption[]>();
  for (const option of options) days.set(option.day, [...(days.get(option.day) ?? []), option]);
  const weeks = [...days.keys()].map(isoWeek);
  const showsWeeks = days.size > DAYS_WITHOUT_WEEKS && new Set(weeks).size > 1;
  return [...days].map(([day, dayOptions], index) => ({
    day,
    options: dayOptions,
    week: showsWeeks && weeks[index] !== weeks[index - 1] ? `KW ${weeks[index]}` : null,
    parts: splitAtNoon(dayOptions),
  }));
}

/** „18:00–20:00“, „18:00“ or „Ganztägig“: on a tile an open end needs no word. */
export const timeLabel = ({ startTime, endTime }: SchedulePollOption): string =>
  startTime ? [startTime, endTime].filter(Boolean).join('–') : 'Ganztägig';

/** „Dienstag“ and „12. Januar“; the year is in every full name for the ear. */
export function dayTitle(day: string, locale: string, weekday: 'long' | 'short' = 'long') {
  const write = (options: Intl.DateTimeFormatOptions) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
  return {
    weekday: write({ weekday }).replace('.', ''),
    date: write({ day: 'numeric', month: 'long' }),
  };
}
