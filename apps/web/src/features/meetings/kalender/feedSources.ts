import {
  type EventInput,
  type EventSourceFuncInfo,
  type EventSourceInput,
} from '@fullcalendar/react';
import { type CalendarEntry, type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { CancelledError, useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { type CalendarColor } from './colors';

/** One request, which answers one or more calendars of a page. */
export interface Feed {
  /** The query key; the range is appended. Has to name the same request as `load`. */
  key: string[];
  /** A load that waits its turn reads `signal`: it is aborted once nothing shows the range. */
  load: (from: string, to: string, query: { signal: AbortSignal }) => Promise<CalendarView>;
  /** Named in notices and on entries; null for what the page is about. */
  project: string | null;
  /** The project whose appointments it holds, and no others; absent for „Mein Kalender“. */
  groupId?: string;
}

/** One calendar of the sidebar: a FullCalendar event source. */
export interface PageCalendar {
  /** The id of its checkbox and of its event source. */
  id: string;
  feed: Feed;
  /** The entries of one kind of the feed; null: all of them. */
  kind: CalendarSource | null;
  /** Of that kind only the entries of one subscribed or own calendar. */
  calendarId?: string;
  /** „Termine“: of that kind all but the entries of these own calendars. */
  except?: string[];
  /** An own calendar, said on its entries. */
  name?: string;
  /** Null: never ticked, so it has no colour yet. */
  color: CalendarColor | null;
  isShown: boolean;
}

export interface FeedRange {
  from: string;
  to: string;
}

/**
 * With a callback of its own FullCalendar says nothing by itself. A load that was cancelled,
 * because nothing shows its range any more, is not an error; every other one is told as before.
 */
function failure(error: Error) {
  if (error instanceof CancelledError) return;
  console.warn('FullCalendar:', `Unhandled event source error: ${error.message}`, error);
}

/**
 * The custom property that paints the entries of a calendar. A source keeps it for as long as
 * it lives, so a new colour neither loads nor empties anything; FullCalendar's event source
 * object has no way to change `color`.
 */
export const colorVariable = (id: string) => `--kalender-${id.replace(/[^\w-]/g, '_')}`;

const NOT_ASKED: FeedRange = { from: '', to: '' };
const feedId = (feed: Feed) => feed.key.join();

export const feedQuery = ({ key, load }: Feed, { from, to }: FeedRange) => ({
  queryKey: [...key, from, to],
  queryFn: (query: { signal: AbortSignal }) => load(from, to, query),
  staleTime: 60_000,
  // The answer can be here before the watcher of the calendar has subscribed to it.
  gcTime: 5 * 60_000,
  // The page says itself what went wrong.
  meta: { silent: true },
});

export const entriesOf = (
  { kind, calendarId, except }: PageCalendar,
  { entries }: Pick<CalendarView, 'entries'>
) =>
  kind
    ? entries.filter(
        (entry) =>
          entry.source === kind &&
          (calendarId === undefined || entry.calendarId === calendarId) &&
          !except?.includes(entry.calendarId ?? '')
      )
    : entries;

export function toEvent(
  entry: CalendarEntry,
  /** The calendar of the page it stands in. */
  { id: calendarId, feed }: Pick<PageCalendar, 'id' | 'feed'>,
  /** The own or subscribed calendar the entry is in. */
  calendar: string | null
): EventInput {
  const { id, title, start, end, allDay, path } = entry;
  return {
    id,
    title,
    start,
    end,
    allDay,
    ...(path ? { url: path } : {}),
    // Only appointments can be moved; the source says no for everything else.
    ...(entry.source === 'event' && entry.editable && { editable: true }),
    extendedProps: { entry, calendarId, project: feed.project, calendar },
  };
}

/**
 * One event source per ticked calendar. FullCalendar tells sources apart by the object, so
 * each keeps its own for as long as the calendar stays the same: ticking another one does
 * not load it again.
 *
 * An entry of several calendars shows once, in the first of them in the order of the sidebar.
 * A calendar of everything in a feed (a project) therefore leaves out what those above it
 * show. When they change it is loaded again with `refetch`, not replaced: what it shows stays
 * until the answer is there.
 */
export function useFeedSources(
  main: Feed,
  calendars: PageCalendar[],
  onView: (view: CalendarView) => void,
  refetch: (sourceId: string) => void
) {
  const queryClient = useQueryClient();
  const [ranges, setRanges] = useState<Record<string, FeedRange>>({});
  const [cache] = useState(() => new Map<string, EventSourceInput>());
  /** What each calendar leaves out, read when its source loads. */
  const [aboveOf] = useState(() => new Map<string, PageCalendar[]>());
  /** Each calendar as last rendered, for what a source keeps beyond its creation. */
  const [latest] = useState(() => new Map<string, PageCalendar>());
  /** The range each feed was last asked for. */
  const [onScreen] = useState(() => new Map<string, string>());

  const fetchFeed = useCallback(
    async (feed: Feed, { startStr, endStr }: EventSourceFuncInfo) => {
      const from = startStr.slice(0, 10);
      const to = endStr.slice(0, 10);
      // FullCalendar also asks while it renders.
      await Promise.resolve();
      setRanges((current) => {
        const last = current[feedId(feed)];
        return last?.from === from && last.to === to
          ? current
          : { ...current, [feedId(feed)]: { from, to } };
      });
      const query = feedQuery(feed, { from, to });
      const isSameRange = onScreen.get(feedId(feed)) === `${from}/${to}`;
      onScreen.set(feedId(feed), `${from}/${to}`);
      // A calendar above a project was ticked: the project keeps what it shows, however old,
      // instead of being empty while it asks again. „Nochmal versuchen“ invalidates first.
      const last = queryClient.getQueryState<CalendarView>(query.queryKey);
      if (isSameRange && last?.data && !last.isInvalidated && last.fetchStatus === 'idle') {
        return last.data;
      }
      return queryClient.fetchQuery(query);
    },
    [queryClient, onScreen]
  );

  const cached = (key: string, create: () => EventSourceInput) => {
    const source = cache.get(key) ?? create();
    cache.set(key, source);
    return source;
  };

  const shown = calendars.filter((calendar) => calendar.isShown);
  const eventSources = shown.map((calendar, index) => {
    const { id, feed, kind } = calendar;
    aboveOf.set(id, kind ? [] : shown.slice(0, index));
    latest.set(id, calendar);
    const key = [feedId(feed), id, feed.project, calendar.name];
    return cached(key.join('|'), () => ({
      id,
      // Grey until the calendar has a colour, which a subscribed one waits for.
      color: `var(${colorVariable(id)}, var(--calendar-grey))`,
      contrastColor: 'var(--white)',
      editable: false,
      failure,
      events: async (info: EventSourceFuncInfo) => {
        const above = aboveOf.get(id) ?? [];
        const [view, ...taken] = await Promise.all([
          fetchFeed(feed, info).then((answer) => {
            if (feedId(feed) === feedId(main)) onView(answer);
            return answer;
          }),
          ...above.map((other) =>
            fetchFeed(other.feed, info).then(
              (answer) => entriesOf(other, answer),
              // What cannot be read is not shown above either.
              () => []
            )
          ),
        ]);
        const ids = new Set(taken.flat().map((entry) => entry.id));
        return entriesOf(latest.get(id)!, view)
          .filter((entry) => !ids.has(entry.id))
          .map((entry) => {
            const subscribed = view.subscriptions.find((other) => other.id === entry.calendarId);
            return toEvent(entry, calendar, calendar.name ?? subscribed?.name ?? null);
          });
      },
    }));
  });
  // The page is asked even with every calendar of its own unticked: only its answer says
  // what is connected, and whether it could be read.
  if (!shown.some(({ feed }) => feedId(feed) === feedId(main))) {
    eventSources.push(
      cached(feedId(main), () => ({
        id: 'unticked',
        failure,
        events: async (info: EventSourceFuncInfo) => {
          onView(await fetchFeed(main, info));
          return [];
        },
      }))
    );
  }

  const leftOut = JSON.stringify(
    shown.map(({ id, except }) => [
      id,
      [...(aboveOf.get(id)?.map((other) => other.id) ?? []), ...(except ?? [])],
    ])
  );
  const lastLeftOut = useRef(new Map<string, string>());
  useEffect(() => {
    const next = new Map(
      (JSON.parse(leftOut) as [string, string[]][]).map(([id, above]) => [id, above.join()])
    );
    // A source that is new loads anyway.
    for (const [id, above] of next) {
      if ((lastLeftOut.current.get(id) ?? above) !== above) refetch(id);
    }
    lastLeftOut.current = next;
  }, [leftOut, refetch]);

  const feeds = [
    ...new Map(
      [main, ...shown.map(({ feed }) => feed)].map((feed) => [feedId(feed), feed])
    ).values(),
  ];
  // Only watches: the notices belong to the range on screen, whichever answer came last.
  const answers = useQueries({
    queries: feeds.map((feed) => ({
      ...feedQuery(feed, ranges[feedId(feed)] ?? NOT_ASKED),
      enabled: false,
    })),
  });

  return { eventSources, feeds, answers };
}
