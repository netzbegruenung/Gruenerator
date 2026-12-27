/** Days as `YYYY-MM-DD`, for the lists of what comes next. */
import { addDays } from '@gruenerator/shared/utils';

/** „Heute“, „Morgen“ or „Mo, 28. Dez“ */
export function dayLabel(day: string, today: string, locale: string): string {
  if (day === today) return 'Heute';
  if (day === addDays(today, 1)) return 'Morgen';
  const dayParts = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const parts = Object.fromEntries(
    dayParts.formatToParts(new Date(day)).map(({ type, value }) => [type, value.replace('.', '')])
  );
  return `${parts.weekday}, ${parts.day}. ${parts.month}`;
}
