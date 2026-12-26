import {
  type EventInput,
  type EventSourceFuncInfo,
  type EventSourceInput,
} from '@fullcalendar/react';
import { type CalendarEntry, type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

/** One request, which answers one or more calendars of a page. */
export interface Feed {
  /** The query key; the range is appended. Has to name the same request as `load`. */
  key: string[];
  load: (from: string, to: string) => Promise<CalendarView>;
}

/** One calendar of the sidebar: a FullCalendar event source. */
export interface PageCalendar {
  /** The id of its checkbox and of its event source. */
  id: string;
  feed: Feed;
  /** The entries of one kind of the feed. */
  kind: CalendarSource;
  /** A `--calendar-*` token of index.css. */
  color: string;
  isShown: boolean;
}

export interface FeedRange {
  from: string;
  to: string;
}

export const feedQuery = ({ key, load }: Feed, { from, to }: FeedRange) => ({
  queryKey: [...key, from, to],
  queryFn: () => load(from, to),
  staleTime: 60_000,
  // The answer can be here before the watcher of the calendar has subscribed to it.
  gcTime: 5 * 60_000,
  // The page says itself what went wrong.
  meta: { silent: true },
});

function toEvent(entry: CalendarEntry): EventInput {
  const { id, title, start, end, allDay, path } = entry;
  return {
    id,
    title,
    start,
    end,
    allDay,
    ...(path ? { url: path } : {}),
    extendedProps: { entry },
  };
}

/**
 * One event source per ticked calendar. FullCalendar tells sources apart by the object, so
 * each keeps its own for as long as the calendar stays the same: ticking another one does
 * not load it again.
 */
export function useFeedSources(
  main: Feed,
  calendars: PageCalendar[],
  onView: (view: CalendarView) => void
) {
  const queryClient = useQueryClient();
  const [range, setRange] = useState<FeedRange | null>(null);
  const [cache] = useState(() => new Map<string, EventSourceInput>());

  const fetchFeed = useCallback(
    async (feed: Feed, { startStr, endStr }: EventSourceFuncInfo) => {
      const next = { from: startStr.slice(0, 10), to: endStr.slice(0, 10) };
      // FullCalendar also asks while it renders.
      await Promise.resolve();
      setRange(next);
      return queryClient.fetchQuery(feedQuery(feed, next));
    },
    [queryClient]
  );

  const cached = (key: string, create: () => EventSourceInput) => {
    const source = cache.get(key) ?? create();
    cache.set(key, source);
    return source;
  };

  const shown = calendars.filter((calendar) => calendar.isShown);
  const eventSources = shown.map(({ id, feed, kind, color }) =>
    cached(`${feed.key.join()}|${id}|${color}`, () => ({
      id,
      color,
      contrastColor: 'var(--white)',
      editable: false,
      events: async (info: EventSourceFuncInfo) => {
        const view = await fetchFeed(feed, info);
        onView(view);
        return view.entries.filter((entry) => entry.source === kind).map(toEvent);
      },
    }))
  );
  // The page is asked even with every calendar unticked: only its answer says what is
  // connected, and whether it could be read.
  if (!shown.some((calendar) => calendar.feed.key.join() === main.key.join())) {
    eventSources.push(
      cached(main.key.join(), () => ({
        id: 'unticked',
        events: async (info: EventSourceFuncInfo) => {
          onView(await fetchFeed(main, info));
          return [];
        },
      }))
    );
  }

  return { range, eventSources };
}
