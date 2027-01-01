/**
 * Was Web und App aus den Einstellungen eines Friends in Worte fassen: die
 * Zeile „Meldet sich …“ und die Wochentage.
 */
import {
  FRIEND_RUN_HOURS,
  type FriendSettingsResponse,
  type FriendTone,
} from '@gruenerator/contracts';

/** Montag zuerst; `day` wie im Vertrag (0 = Sonntag). */
export const FRIEND_WEEKDAYS = [
  { day: 1, short: 'Mo', name: 'Montag' },
  { day: 2, short: 'Di', name: 'Dienstag' },
  { day: 3, short: 'Mi', name: 'Mittwoch' },
  { day: 4, short: 'Do', name: 'Donnerstag' },
  { day: 5, short: 'Fr', name: 'Freitag' },
  { day: 6, short: 'Sa', name: 'Samstag' },
  { day: 0, short: 'So', name: 'Sonntag' },
] as const;

/** „täglich“, „Mo–Fr“ oder „Mo, Mi“: ab drei Tagen am Stück mit Strich. */
export function friendWeekdaysLabel(days: readonly number[]): string {
  if (FRIEND_WEEKDAYS.every((w) => days.includes(w.day))) return 'täglich';
  const runs: string[][] = [[]];
  for (const { day, short } of FRIEND_WEEKDAYS) {
    if (days.includes(day)) runs[runs.length - 1]!.push(short);
    else runs.push([]);
  }
  return runs
    .filter((run) => run.length > 0)
    .map((run) => (run.length > 2 ? `${run[0]}–${run[run.length - 1]}` : run.join(', ')))
    .join(', ');
}

/** Die Tage nach einem Tipp auf `day`; `null` = der letzte bleibt gewählt. */
export function toggleFriendWeekday(days: readonly number[], day: number): number[] | null {
  if (!days.includes(day)) return [...days, day].sort((a, b) => a - b);
  return days.length === 1 ? null : days.filter((d) => d !== day);
}

export function friendStatus(settings: FriendSettingsResponse): string {
  if (!settings.proactive) return 'Meldet sich nicht von selbst';
  if (settings.friendId === 'assistenz') {
    const hour = settings.runHour ?? FRIEND_RUN_HOURS.assistenz.start;
    return `Meldet sich ${friendWeekdaysLabel(settings.weekdays)} ab ${hour} Uhr`;
  }
  const hour = settings.runHour ?? FRIEND_RUN_HOURS.social.start;
  return `Meldet sich ab ${hour} Uhr${settings.sharepic ? ' · mit Sharepic' : ''}`;
}

export const FRIEND_TONE_LABELS: Record<FriendTone, string> = {
  locker: 'Locker',
  sachlich: 'Sachlich',
  knapp: 'Knapp',
};

/** Die Kurzwerte, die auf der Friends-Seite rechts neben den drei Bereichen stehen. */
export function friendGlance(settings: FriendSettingsResponse): {
  when: string;
  what: string;
  delivery: string;
} {
  const on = settings.proactive;
  const delivery = (...extras: (string | false)[]) =>
    [FRIEND_TONE_LABELS[settings.tone], ...(on ? extras : [])].filter(Boolean).join(' · ');

  if (settings.friendId === 'assistenz') {
    const hour = settings.runHour ?? FRIEND_RUN_HOURS.assistenz.start;
    const parts = [
      settings.readBoards && 'Boards',
      settings.readCalendar && 'Kalender',
      settings.lagebild && 'Lage',
      settings.partyNews && 'Grüne',
      settings.recap && 'Rückblick',
    ];
    const chosen = parts.filter(Boolean);
    const named = chosen.slice(0, 2).join(', ');
    return {
      when: `${friendWeekdaysLabel(settings.weekdays)}, ab ${hour} Uhr`,
      what:
        chosen.length === parts.length
          ? 'Alles'
          : chosen.length === 0
            ? 'Nichts gewählt'
            : chosen.length > 2
              ? `${named} +${chosen.length - 2}`
              : named,
      delivery: delivery(settings.push && 'Push', settings.email && 'Mail'),
    };
  }

  return {
    when: `Ab ${settings.runHour ?? FRIEND_RUN_HOURS.social.start} Uhr`,
    what:
      settings.postsFor ||
      settings.account ||
      (settings.project?.defaults.postsFor ? 'Aus dem Projekt' : 'Aus deinen Rollen'),
    delivery: delivery(settings.sharepic && 'Sharepic', settings.email && 'Mail'),
  };
}
