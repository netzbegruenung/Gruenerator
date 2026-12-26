import {
  type DatesSetInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput,
  type EventSourceFuncInfo,
  useCalendarController,
} from '@fullcalendar/react';
import deLocale from '@fullcalendar/react/locales/de';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { Button, cn, useAnnouncement, WidgetNote } from '@gruenerator/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { quietButton } from '../components/buttons';

import { useCalendarStore } from './calendarStore';
import { EventCalendar } from './event-calendar';
import { ExternalEntryDialog } from './ExternalEntryDialog';
import { listedSources, SOURCES } from './sources';

// Outside the component: a new object per render would make FullCalendar set the option again.
const VIEWS = ['timeGridDay', 'timeGridWeek', 'dayGridMonth', 'listWeek'];
const LOCALES = [deLocale];
// „KW 52“; the default of the month view is „KW52“.
const WEEK_NUMBER = { week: 'short' } as const;
// On a phone the whole time stands above the title, which may take two lines.
const VIEW_OPTIONS_LIST = {
  listItemEventInnerClass: 'gap-2 text-sm max-md:flex-wrap max-md:gap-y-0.5',
};
// A number lets the rows grow instead of hiding every entry of a low row.
const VIEW_OPTIONS = { dayGridMonth: { dayMaxEvents: 3 }, list: VIEW_OPTIONS_LIST };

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

function eventContent({ event, timeText, timeClass, titleClass, view }: EventDisplayInfo) {
  const isList = view.type.startsWith('list');
  const { name, Icon } = SOURCES[(event.extendedProps.entry as CalendarEntry).source];
  return (
    <>
      {timeText && (
        <div className={cn(timeClass, isList && 'max-md:w-full max-md:max-w-none')}>{timeText}</div>
      )}
      {/* Cut with an ellipsis; the whole title stays in the tooltip and for screen readers. */}
      <div
        className={cn(
          titleClass,
          'min-w-0 overflow-hidden text-ellipsis whitespace-nowrap',
          isList && 'max-md:line-clamp-2 max-md:w-full max-md:whitespace-normal'
        )}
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
  /** What stands beside the calendar, with what is known about the shown range. */
  sidebar: (calendar: {
    view: CalendarView | null;
    /** The last known one, so it does not vanish while another range loads. */
    connected: CalendarView['connected'];
    /** `YYYY-MM-DD` */
    gotoDate: (day: string) => void;
  }) => ReactNode;
}

/**
 * The calendar with what stands beside it; where the entries come from is up to the page.
 * Fills the height of a flex column.
 */
export function CalendarSurface({
  queryKey,
  load,
  initialView,
  initialDate,
  onShow,
  sidebar,
}: CalendarSurfaceProps) {
  // The controller is one stable object that mutates inside; the calendar below has to render
  // again when it changes, which React Compiler would prevent.
  'use no memo';
  const controller = useCalendarController();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const hidden = useCalendarStore((state) => state.hidden);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [connected, setConnected] = useState<CalendarView['connected']>(null);
  const [external, setExternal] = useState<{ entry: CalendarEntry; el: HTMLElement } | null>(null);
  const calendarRef = useRef<HTMLDivElement>(null);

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
      if (view.connected) setConnected(view.connected);
      return view.entries.filter((entry) => !hidden.includes(entry.source)).map(toEvent);
    },
    [queryClient, query, hidden]
  );

  const retry = () => {
    void queryClient.invalidateQueries({ queryKey: [queryKey], refetchType: 'none' });
    controller.view?.calendar.refetchEvents();
  };

  const eventClick = ({ event, el, jsEvent }: EventClickInfo) => {
    const entry = event.extendedProps.entry as CalendarEntry;
    if (!entry.path) return setExternal({ entry, el });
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
  // „All“ only about exactly what the sidebar lists, and only once it is known what that is.
  const listed = listedSources(view ?? null, connected);
  const isAllHidden =
    connected !== null && [...listed.own, ...listed.external].every((id) => hidden.includes(id));
  const hiddenNote = isAllHidden ? 'Alle Kalender sind ausgeblendet.' : '';
  useAnnouncement(hiddenNote);
  // Never „no appointments“ while something is left out: hidden, or not readable.
  const emptyText = isAllHidden
    ? ''
    : view
      ? view.unavailable.length === 0
        ? 'Keine Termine in diesem Zeitraum'
        : ''
      : shown.isError
        ? ''
        : 'Wird geladen …';

  // The dialog has no trigger of its own that Radix could return the focus to.
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    if (external?.el.isConnected) external.el.focus();
    else calendarRef.current?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col pt-2">
      {/* Above both columns, so the sidebar and the calendar keep a common top. */}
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
      {hiddenNote && (
        <div className="mb-4">
          <WidgetNote>{hiddenNote}</WidgetNote>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-4">
        {sidebar({ view: view ?? null, connected, gotoDate: (day) => controller.gotoDate(day) })}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {/* The calendar takes what is left; on a very low screen the page scrolls instead. */}
          <div
            ref={calendarRef}
            role="region"
            aria-label="Kalender"
            tabIndex={-1}
            className="min-h-[28rem] flex-1"
          >
            <EventCalendar
              controller={controller}
              availableViews={VIEWS}
              initialView={initialView}
              {...(initialDate ? { initialDate } : {})}
              height="100%"
              // The recordings of a party are mostly later in the day than the default of 6:00.
              scrollTime="08:00"
              views={VIEW_OPTIONS}
              weekNumbers
              weekNumberFormat={WEEK_NUMBER}
              navLinks
              timeZone="Europe/Berlin"
              locales={LOCALES}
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
        </div>
      </div>

      {external && (
        <ExternalEntryDialog
          entry={external.entry}
          onClose={() => setExternal(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </div>
  );
}
