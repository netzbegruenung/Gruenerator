import {
  FRIEND_RUN_HOURS,
  type AssistenzFriendSettingsResponse,
  type FriendLatestResponse,
  type MonitorLocale,
} from '@gruenerator/contracts';

/** „12. Jan.“, in Österreich „12. Jän.“, aus `YYYY-MM-DD`. */
export const shortDay = (day: string, locale: MonitorLocale): string =>
  new Intl.DateTimeFormat(locale === 'at' ? 'de-AT' : 'de-DE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** Die Stunde in Berlin, 0 bis 23. */
const berlinHour = (date: Date): number =>
  Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Europe/Berlin',
    }).format(date)
  );

/** Warum heute (noch) kein Briefing da ist. */
export function friendWaitingText(
  { today, hinted }: Pick<FriendLatestResponse, 'today' | 'hinted'>,
  settings: AssistenzFriendSettingsResponse,
  day: string
): string {
  switch (today) {
    case 'posted':
      return 'Das Briefing von heute ist nicht mehr da.';
    case 'silent':
      return hinted
        ? 'Heute gibt es kein Briefing, aber Groala hat dir geschrieben.'
        : 'Heute gibt es nichts Neues für dich.';
    case 'failed':
      return 'Das hat heute noch nicht geklappt. Groala versucht es später noch einmal.';
    case 'pending':
      return 'Groala schreibt gerade dein Briefing.';
    case null: {
      const hour = settings.runHour ?? FRIEND_RUN_HOURS.assistenz.start;
      if (!settings.weekdays.includes(new Date(day).getUTCDay()))
        return 'Für heute hast du kein Briefing eingestellt.';
      return berlinHour(new Date()) < hour
        ? `Groala meldet sich heute ab ${hour} Uhr.`
        : 'Dein Briefing für heute ist noch nicht da.';
    }
  }
}
