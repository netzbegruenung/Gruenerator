/**
 * Termine einer Terminumfrage gegen alle Kalender einer Person: Google, Outlook und
 * mit `withOwn` die eigenen (Termine im Grünerator, festgelegte Terminumfragen, Abos).
 * Wer die eigenen lesen darf, entscheidet, wer aufruft.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type SchedulePollOption } from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';
import { berlinDay, shiftDay } from '../briefing/time.js';
import { EXTERNAL_TIMEOUT_MS, pollEntry, SOURCE_TIMEOUT_MS } from '../calendar/calendarView.js';
import { listEventEntries } from '../calendar/events/eventRepository.js';
import { loadSubscriptions } from '../calendar/ics/subscriptions.js';
import { freeIntervals } from '../connections/calendar.js';
import { readConnectedCalendars } from '../connections/connectedCalendars.js';

import { calendarWindows, matchSlot, type CalendarData, type SlotFit } from './calendarMatch.js';
import { listDecidedPolls } from './pollRepository.js';

const log = createLogger('pollCalendar');

const CALENDAR_NAME = {
  'google-calendar': 'Google Kalender',
  'microsoft-calendar': 'Outlook-Kalender',
} as const;

export interface PollCalendarMatch {
  /** Leer, wenn nichts lesbar war; sonst je Termin der Terminumfrage einer. */
  options: { optionId: string; fit: SlotFit; events: string[] }[];
  read: string[];
  unreadable: string[];
  /** Google oder Outlook ist verbunden, oder das war gerade nicht zu erfahren. */
  hasConnected: boolean;
}

/**
 * Die eigenen Termine im Grünerator, die festgelegten Terminumfragen und die abonnierten
 * Kalender, wie ein verbundener Kalender gelesen. Was nicht oder nicht ganz
 * lesbar ist, steht in `unreadable`; „frei“ zählt dann nur für das Gelesene.
 */
async function readOwnCalendars(
  userId: string,
  token: string,
  windows: { start: Date; end: Date }[]
) {
  const loaded = await Promise.all(
    windows.map(async (window) => {
      const from = berlinDay(window.start);
      const to = shiftDay(berlinDay(window.end), 1);
      // Die Fristen der Kalenderansicht.
      const [events, polls, subscribed] = await Promise.allSettled([
        withTimeout(listEventEntries(userId, from, to, null), SOURCE_TIMEOUT_MS, 'event'),
        withTimeout(listDecidedPolls(userId, from, to), SOURCE_TIMEOUT_MS, 'poll'),
        withTimeout(
          loadSubscriptions(userId, window.start, window.end),
          EXTERNAL_TIMEOUT_MS,
          'subscription'
        ),
      ]);
      return { window, events, polls, subscribed };
    })
  );
  const read = new Set<string>();
  const unreadable = new Set<string>();
  const entries = new Map<string, CalendarData['events'][number]>();
  const add = (list: readonly CalendarData['events'][number][]) => {
    for (const { id, title, start, end, allDay } of list) {
      entries.set(`${id}|${start}`, { id, title, start, end, allDay });
    }
  };
  // Fehlt einer Quelle auch nur ein Zeitraum, hieße der sonst „frei“: dann
  // zählt sie ganz nicht, wie ein verbundener Kalender.
  const eventsFailed = loaded.filter((l) => l.events.status === 'rejected').length;
  const pollsFailed = loaded.filter((l) => l.polls.status === 'rejected').length;
  const subscriptionsFailed = loaded.filter((l) => l.subscribed.status === 'rejected').length;
  if (eventsFailed || pollsFailed || subscriptionsFailed) {
    // Nur Zahlen: eine Fehlermeldung kann aus dem Kalender zitieren.
    log.warn('[PollCalendar] own calendar read failed', {
      userId,
      windows: loaded.length,
      eventsFailed,
      subscriptionsFailed,
      ...(pollsFailed && { pollsFailed }),
    });
  }
  for (const { events, polls, subscribed } of loaded) {
    if (!eventsFailed && events.status === 'fulfilled') {
      add(events.value.entries);
      read.add('eigene Termine');
      if (!events.value.complete) unreadable.add('eigene Termine');
    } else unreadable.add('eigene Termine');
    // Ohne festgelegte Terminumfrage im Zeitraum gibt es nichts zu nennen.
    if (!pollsFailed && polls.status === 'fulfilled') {
      // Die Terminumfrage selbst steht sich nicht im Weg, auch wenn sie schon festgelegt ist.
      const others = polls.value.filter(({ shareToken }) => shareToken !== token);
      add(others.map(pollEntry));
      if (others.length > 0) read.add(`festgelegte Umfragen (${SCHEDULE_POLL_COPY.plural})`);
    } else unreadable.add(`festgelegte Umfragen (${SCHEDULE_POLL_COPY.plural})`);
    if (!subscriptionsFailed && subscribed.status === 'fulfilled') {
      add(subscribed.value.entries);
      for (const { name, status } of subscribed.value.subscriptions) {
        (status === 'ok' ? read : unreadable).add(`abonnierter Kalender „${name}“`);
      }
    } else unreadable.add('abonnierte Kalender');
  }
  const events = [...entries.values()];
  // Ohne jedes Gelesene gibt es nichts, worin die Person „frei“ sein könnte.
  const data: CalendarData | null =
    read.size > 0
      ? {
          events,
          // Ganztägiges blockiert nichts.
          free: loaded.flatMap(({ window }) =>
            freeIntervals(
              window.start.toISOString(),
              window.end.toISOString(),
              events.filter((e) => !e.allDay)
            )
          ),
        }
      : null;
  return { data, read: [...read], unreadable: [...unreadable] };
}

export async function matchPollCalendar(
  userId: string,
  { token, options }: { token: string; options: readonly SchedulePollOption[] },
  { withOwn }: { withOwn: boolean }
): Promise<PollCalendarMatch> {
  const ranges = calendarWindows(options);
  const [windows, mine] = await Promise.all([
    // `strict`: ein Ausfall der Verbindungen sähe sonst aus wie „nichts verbunden“.
    Promise.all(
      ranges.map(({ start, end }) => readConnectedCalendars(userId, start, end, { strict: true }))
    ).catch((error: unknown) => {
      log.warn(`[PollCalendar] connections failed: ${(error as Error).message}`);
      return null;
    }),
    withOwn ? readOwnCalendars(userId, token, ranges) : null,
  ]);
  const calendars = windows?.flat() ?? [];
  const readable: CalendarData[] = [];
  const read: string[] = [];
  const unreadable: string[] = windows ? [] : ['verbundene Kalender'];
  for (const provider of new Set(calendars.map((c) => c.provider))) {
    const parts = calendars.filter((c) => c.provider === provider).map((c) => c.data);
    const loaded = parts.filter((data) => data !== null);
    // Fehlt nur ein Zeitraum, hieße der sonst „belegt".
    if (loaded.length < parts.length) {
      unreadable.push(CALENDAR_NAME[provider]);
      continue;
    }
    read.push(CALENDAR_NAME[provider]);
    readable.push({
      events: loaded.flatMap((data) => data.events),
      free: loaded.flatMap((data) => data.free),
    });
  }
  if (mine) {
    if (mine.data) readable.push(mine.data);
    read.push(...mine.read);
    unreadable.push(...mine.unreadable);
  }
  return {
    options:
      readable.length === 0
        ? []
        : options.map((option) => ({ optionId: option.id, ...matchSlot(option, readable) })),
    read,
    unreadable,
    hasConnected: !windows || calendars.length > 0,
  };
}
