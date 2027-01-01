/**
 * The calendar of one person: appointments, recordings, decided Terminumfragen,
 * due board cards, the connected external calendars and the subscribed ones. A source
 * that fails is named in `unavailable`; the others are still shown.
 */
import {
  type CalendarEntry,
  type CalendarProvider,
  calendarProviderSchema,
  type CalendarSource,
  calendarSourceSchema,
  type CalendarView,
  type MeetingListItem,
  type SchedulePollSlot,
} from '@gruenerator/contracts';
import { evaluationPath, meetingPath } from '@gruenerator/shared/utils';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';
import { listMyOpenCards, type MyOpenCard } from '../boards/myOpenCards.js';
import { berlinInstant, shiftDay } from '../briefing/time.js';
import { readConnectedCalendars } from '../connections/connectedCalendars.js';
import { hasEarlyAccess } from '../earlyAccess/earlyAccess.js';
import { ASSUMED_DURATION_SECONDS, listMeetingsBetween } from '../meetings/meetingRepository.js';
import { listDecidedPolls } from '../schedulePolls/pollRepository.js';
import { pollPath } from '../schedulePolls/pollService.js';

import { listEventEntries } from './events/eventRepository.js';
import { loadSubscriptions } from './ics/subscriptions.js';

const log = createLogger('calendar');

export const SOURCE_TIMEOUT_MS = 5_000;
export const CARDS_TIMEOUT_MS = 10_000;
export const EXTERNAL_TIMEOUT_MS = 15_000;
const CARDS_MAX_BOARDS = 200;
const ASSUMED_POLL_MS = 60 * 60_000;

const later = (instant: Date, ms: number) => new Date(instant.getTime() + ms).toISOString();

function recordingPath(meeting: MeetingListItem): string {
  if (meeting.status === 'ready') return meetingPath(meeting);
  return meeting.recordingId ? evaluationPath(meeting.recordingId) : '/meetings/aufnahmen';
}

export function meetingEntry(meeting: MeetingListItem): CalendarEntry {
  const seconds = meeting.durationSeconds ?? ASSUMED_DURATION_SECONDS;
  return {
    id: `recording:${meeting.id}`,
    source: 'recording',
    title: meeting.title,
    allDay: false,
    start: meeting.startedAt,
    end: later(new Date(meeting.startedAt), seconds * 1000),
    path: recordingPath(meeting),
    calendarId: null,
    editable: false,
  };
}

function slotTimes({ day, startTime, endTime }: SchedulePollSlot) {
  if (startTime === null) return { allDay: true, start: day, end: shiftDay(day, 1) };
  const start = berlinInstant(day, startTime);
  return {
    allDay: false,
    start: start.toISOString(),
    end:
      endTime === null ? later(start, ASSUMED_POLL_MS) : berlinInstant(day, endTime).toISOString(),
  };
}

export function pollEntry(
  poll: Awaited<ReturnType<typeof listDecidedPolls>>[number]
): CalendarEntry {
  return {
    id: `poll:${poll.shareToken}`,
    source: 'poll',
    title: poll.title,
    ...slotTimes(poll.slot),
    path: pollPath(poll.shareToken),
    calendarId: null,
    editable: false,
  };
}

export function cardEntry(card: MyOpenCard & { dueDate: string }): CalendarEntry {
  return {
    id: `card:${card.boardId}:${card.cardId}`,
    source: 'card',
    title: card.title,
    allDay: true,
    start: card.dueDate,
    end: shiftDay(card.dueDate, 1),
    path: `/boards/${card.boardId}?card=${encodeURIComponent(card.cardId)}`,
    calendarId: null,
    editable: false,
  };
}

/** By beginning; the all-day entries of a day come first. */
export function byStart(a: CalendarEntry, b: CalendarEntry): number {
  const at = (e: CalendarEntry) =>
    (e.allDay ? berlinInstant(e.start, '00:00') : new Date(e.start)).getTime();
  return at(a) - at(b) || Number(b.allDay) - Number(a.allDay);
}

interface Loaded {
  entries: CalendarEntry[];
  unavailable: CalendarSource[];
}

async function loadCards(userId: string, from: string, to: string): Promise<Loaded> {
  let incomplete = false;
  const cards = await listMyOpenCards(userId, {
    ownUnassigned: true,
    maxBoards: CARDS_MAX_BOARDS,
    onBoardError: () => (incomplete = true),
  });
  const due = cards.filter(
    (card): card is MyOpenCard & { dueDate: string } =>
      card.dueDate !== null && card.dueDate >= from && card.dueDate < to
  );
  return { entries: due.map(cardEntry), unavailable: incomplete ? ['card'] : [] };
}

type External = Loaded & { connected: CalendarProvider[] };

async function loadExternal(userId: string, from: string, to: string): Promise<External> {
  // Without Nango nothing can be connected, and asking for a connection would throw.
  if (!env.NANGO_SECRET_KEY) return { entries: [], unavailable: [], connected: [] };
  const calendars = await readConnectedCalendars(
    userId,
    berlinInstant(from, '00:00'),
    berlinInstant(to, '00:00'),
    { strict: true, eventsOnly: true }
  );
  const entries = calendars.flatMap(({ provider, data }) =>
    (data?.events ?? []).flatMap((event): CalendarEntry[] => {
      // An all-day event is a date, whatever time zone the provider writes behind it.
      const start = event.allDay ? event.start.slice(0, 10) : event.start;
      const end = event.allDay ? event.end.slice(0, 10) : event.end;
      // The window is in instants, so the day before can reach into it.
      if (event.allDay && (end <= from || start >= to)) return [];
      return [
        {
          id: `${provider}:${event.id}`,
          source: provider,
          title: event.title.trim() || 'Ohne Titel',
          allDay: event.allDay,
          start,
          end,
          path: null,
          calendarId: null,
          editable: false,
        },
      ];
    })
  );
  return {
    entries,
    unavailable: calendars.filter((c) => c.data === null).map((c) => c.provider),
    connected: calendars.map((c) => c.provider),
  };
}

/** Loads sources one by one; `failed` collects those that did not answer in time. */
export function sourceAttempts(context: Record<string, string>, logger = log) {
  const failed: CalendarSource[] = [];
  /** null = failed or too slow; `sources` then count as unavailable. */
  const attempt = async <T>(
    name: string,
    sources: readonly CalendarSource[],
    ms: number,
    load: () => Promise<T>
  ): Promise<T | null> => {
    try {
      return await withTimeout(load(), ms, name);
    } catch (error) {
      logger.warn(`calendar source ${name} failed`, {
        ...context,
        error: (error as Error).message,
      });
      failed.push(...sources);
      return null;
    }
  };
  return { attempt, failed };
}

/** `from` and `to` are days in Berlin, `to` is not part of the range. */
export async function loadCalendarView({
  userId,
  from,
  to,
  external,
  maxEvents,
  sources = calendarSourceSchema.options,
}: {
  userId: string;
  from: string;
  to: string;
  external: boolean;
  /** Appointments at most; without it what a page shows. */
  maxEvents?: number;
  /** Which of the Grünerator's own sources are read; external ones go by `external`. */
  sources?: readonly CalendarSource[];
}): Promise<CalendarView> {
  const { attempt, failed } = sourceAttempts({ userId });
  const wants = (source: CalendarSource) => sources.includes(source);

  const [recordings, polls, cards, calendars, events, subscribed] = await Promise.all([
    wants('recording')
      ? attempt('recording', ['recording'], SOURCE_TIMEOUT_MS, async () => {
          // Whoever may not open meetings does not learn of them here either.
          if (!(await hasEarlyAccess(userId, 'meetings'))) return [];
          const meetings = await listMeetingsBetween(
            userId,
            berlinInstant(from, '00:00'),
            berlinInstant(to, '00:00')
          );
          return meetings.map(meetingEntry);
        })
      : null,
    wants('poll')
      ? attempt('poll', ['poll'], SOURCE_TIMEOUT_MS, async () =>
          (await listDecidedPolls(userId, from, to)).map(pollEntry)
        )
      : null,
    wants('card')
      ? attempt('card', ['card'], CARDS_TIMEOUT_MS, () => loadCards(userId, from, to))
      : null,
    external
      ? attempt('external', calendarProviderSchema.options, EXTERNAL_TIMEOUT_MS, () =>
          loadExternal(userId, from, to)
        )
      : null,
    wants('event')
      ? attempt('event', ['event'], SOURCE_TIMEOUT_MS, async () => {
          const { entries, complete } = await listEventEntries(userId, from, to, null, maxEvents);
          if (!complete) failed.push('event');
          return entries;
        })
      : null,
    external
      ? attempt('subscription', ['subscription'], EXTERNAL_TIMEOUT_MS, () =>
          loadSubscriptions(userId, berlinInstant(from, '00:00'), berlinInstant(to, '00:00'))
        )
      : null,
  ]);

  const unavailable = new Set([
    ...failed,
    ...(cards?.unavailable ?? []),
    ...(calendars?.unavailable ?? []),
    ...(subscribed?.subscriptions.some((s) => s.status !== 'ok') ? ['subscription' as const] : []),
  ]);
  return {
    entries: [
      ...(recordings ?? []),
      ...(polls ?? []),
      ...(cards?.entries ?? []),
      ...(calendars?.entries ?? []),
      ...(events ?? []),
      ...(subscribed?.entries ?? []),
    ].sort(byStart),
    unavailable: calendarSourceSchema.options.filter((source) => unavailable.has(source)),
    connected: calendars?.connected ?? null,
    subscriptions: subscribed?.subscriptions ?? [],
  };
}
