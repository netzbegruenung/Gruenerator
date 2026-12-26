/** Days as `YYYY-MM-DD`, for the lists of what comes next. */
const DAY_MS = 86_400_000;
const dayParts = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** „Heute“, „Morgen“ or „Mo, 28. Dez“ */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Heute';
  if (day === addDays(today, 1)) return 'Morgen';
  const parts = Object.fromEntries(
    dayParts.formatToParts(new Date(day)).map(({ type, value }) => [type, value.replace('.', '')])
  );
  return `${parts.weekday}, ${parts.day}. ${parts.month}`;
}
