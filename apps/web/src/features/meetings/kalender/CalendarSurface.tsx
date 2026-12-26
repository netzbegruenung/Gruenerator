import {
  type DatesSetInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput,
  type EventSourceFuncInfo,
} from '@fullcalendar/react';
import deLocale from '@fullcalendar/react/locales/de';
import { type CalendarEntry, type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { Button, Checkbox, cn, WidgetNote } from '@gruenerator/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { quietButton } from '../components/buttons';

import { EventCalendar } from './event-calendar';
import { ExternalEntryDialog } from './ExternalEntryDialog';
import { SOURCE_IDS, SOURCES } from './sources';

/** Which sources this browser leaves out. Entries themselves are never stored. */
const HIDDEN_KEY = 'gruenerator-kalender-ausgeblendet';
const VIEWS = ['timeGridDay', 'timeGridWeek', 'dayGridMonth', 'listWeek'];

function readHidden(): CalendarSource[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]');
    return SOURCE_IDS.filter((source) => Array.isArray(stored) && stored.includes(source));
  } catch {
    return [];
  }
}

function toEvent(entry: CalendarEntry): EventInput {
  const { id, title, start, end, allDay, path, source } = entry;
  return {
    id,
    title,
    start,
    end,
    allDay,
    ...(path ? { url: path } : {}),
    color: SOURCES[source].color,
    contrastColor: 'var(--white)',
    extendedProps: { entry },
  };
}

function eventContent({ event, timeText, timeClass, titleClass }: EventDisplayInfo) {
  const { name, Icon } = SOURCES[(event.extendedProps.entry as CalendarEntry).source];
  return (
    <>
      {timeText && <div className={timeClass}>{timeText}</div>}
      {/* Cut with an ellipsis; the whole title stays in the tooltip and for screen readers. */}
      <div
        className={cn(titleClass, 'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap')}
        title={event.title}
      >
        <Icon aria-hidden className="me-1 inline size-[1.1em] align-[-0.15em]" />
        <span className="sr-only">{name}: </span>
        {event.title}
      </div>
    </>
  );
}

export interface CalendarSurfaceProps {
  /** Both have to be stable: a new one loads the calendar again. */
  queryKey: string;
  load: (from: string, to: string) => Promise<CalendarView>;
  initialView: string;
  initialDate: string | null;
  onShow: (view: string, date: Date) => void;
  /** The head of the page, with the source filters placed in it. */
  header: (filters: ReactNode) => ReactNode;
  /** What the page adds above the calendar, once the shown range is read. */
  hint?: (view: CalendarView) => ReactNode;
}

/**
 * The calendar with its sources; where the entries come from is up to the page. Fills the
 * height of a flex column.
 */
export function CalendarSurface({
  queryKey,
  load,
  initialView,
  initialDate,
  onShow,
  header,
  hint,
}: CalendarSurfaceProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [hidden, setHidden] = useState(readHidden);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [external, setExternal] = useState<CalendarEntry | null>(null);

  const query = useCallback(
    (from: string, to: string) => ({
      queryKey: [queryKey, from, to],
      queryFn: () => load(from, to),
      staleTime: 60_000,
      // The answer can be here before the watcher below has subscribed to it.
      gcTime: 5 * 60_000,
      // The page says itself what went wrong.
      meta: { silent: true },
    }),
    [queryKey, load]
  );
  // Only watches: the notices belong to the range on screen, whichever answer came last.
  const shown = useQuery({ ...query(range?.from ?? '', range?.to ?? ''), enabled: false });

  const events = useCallback(
    async ({ startStr, endStr }: EventSourceFuncInfo) => {
      const from = startStr.slice(0, 10);
      const to = endStr.slice(0, 10);
      // FullCalendar also asks while it renders.
      await Promise.resolve();
      setRange({ from, to });
      const view = await queryClient.fetchQuery(query(from, to));
      return view.entries.filter((entry) => !hidden.includes(entry.source)).map(toEvent);
    },
    [queryClient, query, hidden]
  );

  const toggle = (source: CalendarSource, isShown: boolean) => {
    const next = isShown ? hidden.filter((other) => other !== source) : [...hidden, source];
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
  };

  const retry = () => {
    void queryClient.invalidateQueries({ queryKey: [queryKey], refetchType: 'none' });
    // A new list makes a new `events` function, and FullCalendar asks again. A counter the
    // function does not read would be dropped by React Compiler.
    setHidden((sources) => [...sources]);
  };

  const eventClick = ({ event, jsEvent }: EventClickInfo) => {
    const entry = event.extendedProps.entry as CalendarEntry;
    if (!entry.path) return setExternal(entry);
    // With a modifier key the browser opens the link itself.
    if (jsEvent.metaKey || jsEvent.ctrlKey || jsEvent.shiftKey || jsEvent.altKey) return;
    jsEvent.preventDefault();
    void navigate(entry.path);
  };

  const datesSet = useCallback(
    ({ view }: DatesSetInfo) => onShow(view.type, view.calendar.getDate()),
    [onShow]
  );

  const view = shown.isError ? null : shown.data;
  const problems = shown.isError
    ? ['Der Kalender konnte nicht geladen werden.']
    : (view?.unavailable ?? []).map((source) => SOURCES[source].unavailable);
  const emptyText = view
    ? 'Keine Termine in diesem Zeitraum'
    : shown.isError
      ? ''
      : 'Wird geladen …';

  const filters = (
    <fieldset className="m-0 flex flex-wrap gap-x-5 border-none p-0">
      <legend className="sr-only">Quellen</legend>
      {SOURCE_IDS.map((source) => {
        const { filterLabel, Icon } = SOURCES[source];
        return (
          <label
            key={source}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-widget text-foreground"
          >
            <Checkbox
              checked={!hidden.includes(source)}
              onCheckedChange={(checked) => toggle(source, checked === true)}
            />
            <Icon aria-hidden className="size-4 text-muted-foreground" />
            {filterLabel}
          </label>
        );
      })}
    </fieldset>
  );

  return (
    <>
      {header(filters)}

      {problems.length > 0 && (
        <div role="alert" className="mb-4 flex flex-col items-start gap-sm">
          {problems.map((problem) => (
            <WidgetNote key={problem}>{problem}</WidgetNote>
          ))}
          <Button variant="brand-outline" className={quietButton} onClick={retry}>
            Nochmal versuchen
          </Button>
        </div>
      )}
      {view && hint && <div className="mb-3 empty:hidden">{hint(view)}</div>}

      {/* The calendar takes what is left; on a very low screen the page scrolls instead. */}
      <div className="min-h-[28rem] flex-1">
        <EventCalendar
          availableViews={VIEWS}
          initialView={initialView}
          {...(initialDate ? { initialDate } : {})}
          height="100%"
          // The recordings of a party are mostly later in the day than the default of 6:00.
          scrollTime="08:00"
          // A number lets the rows grow instead of hiding every entry of a low row.
          views={{ dayGridMonth: { dayMaxEvents: 3 } }}
          timeZone="Europe/Berlin"
          locales={[deLocale]}
          locale="de"
          listText="Liste"
          // The spoken name has to contain the visible one (WCAG 2.5.3); the German
          // defaults say „Wochenansicht“ for „Woche“ and „Diese Woche“ for „Heute“.
          todayHint="Heute"
          viewHint="$0"
          nowIndicator
          dayMaxEvents
          eventInteractive
          events={events}
          eventContent={eventContent}
          eventClick={eventClick}
          datesSet={datesSet}
          noEventsContent={() => <>{emptyText}</>}
        />
      </div>

      {external && <ExternalEntryDialog entry={external} onClose={() => setExternal(null)} />}
    </>
  );
}
