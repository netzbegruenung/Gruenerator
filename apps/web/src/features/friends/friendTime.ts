import { type MonitorLocale } from '@gruenerator/contracts';

/** „12. Jan.“, in Österreich „12. Jän.“, aus `YYYY-MM-DD`. */
export const shortDay = (day: string, locale: MonitorLocale): string =>
  new Intl.DateTimeFormat(locale === 'at' ? 'de-AT' : 'de-DE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** Die Stunde in Berlin, 0 bis 23. */
export const berlinHour = (date: Date): number =>
  Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Europe/Berlin',
    }).format(date)
  );
