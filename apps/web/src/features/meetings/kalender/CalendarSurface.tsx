import {
  type CalendarApi,
  type DateSelectInfo,
  type DatesSetInfo,
  type EventApi,
  type EventClickInfo,
  type EventDisplayInfo,
  useCalendarController,
} from '@fullcalendar/react';
import deLocale from '@fullcalendar/react/locales/de';
import deAtLocale from '@fullcalendar/react/locales/de-at';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { berlinDay } from '@gruenerator/shared/utils';
import { Button, cn, useAnnouncement, WidgetNote } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '../../../stores/authStore';
import { quietButton } from '../components/buttons';
import { messageOf } from '../useMeetings';

import { entriesByDay } from './agenda';
import { colorValue } from './colors';
import { compactContent, listDayOptions, OWN_VIEWS, viewsFor } from './compactViews';
import { entryOrigin, type ProjectOf } from './EntryRow';
import { EventCalendar, type EventCalendarProps } from './event-calendar';
import { type EventChange, newTimes, type EventTimes } from './eventTimes';
import { ExternalEntryDialog } from './ExternalEntryDialog';
import {
  colorVariable,
  entriesOf,
  type Feed,
  type PageCalendar,
  toEvent,
  useFeedSources,
} from './feedSources';
import { type CalendarLayout } from './layout';
import { calendarKeys } from './loadCalendar';
import { MonthAgenda, MonthDay } from './MonthAgenda';
import { listedSources, SOURCES } from './sources';
import { useSwipe } from './swipe';
import { useMoveAppointment } from './useAppointments';
import { nameOf, type ViewName, viewFor } from './useCalendarAddress';

// Outside the component: a new object per render would make FullCalendar set the option again.
const VIEWS = ['timeGridDay', 'timeGridWeek', 'dayGridMonth', 'multiMonthYear', 'listWeek'];
const COMPACT_VIEW_NAMES = [
  'timeGridDay',
  'timeGridThreeDay',
  'timeGridWeek',
  'dayGridMonth',
  'listWeeks',
];
const LOCALES = [deLocale, deAtLocale];
// „KW 52“; the default of the month view is „KW52“.
const WEEK_NUMBER = { week: 'short' } as const;
// „09:00“; the default „09 Uhr“ is cut off in a cell.
const CLOCK = { hour: '2-digit', minute: '2-digit' } as const;
// On a phone the whole time stands above the title, which may take two lines.
const VIEW_OPTIONS_LIST = {
  listItemEventInnerClass: 'gap-2 text-sm max-md:flex-wrap max-md:gap-y-0.5',
};
// A number lets the rows grow instead of hiding every entry of a low row.
const VIEW_OPTIONS = {
  ...OWN_VIEWS,
  dayGridMonth: {
    dayMaxEvents: 3,
    eventTimeFormat: CLOCK,
    // To the right, away from „KW 52“ on the left, like in the year and on a phone.
    dayHeaderAlign: 'end',
    dayCellTopClass: 'justify-end!',
  } as const,
  multiMonth: {
    eventTimeFormat: CLOCK,
    moreLinkText: (count: number) => `+${count} weitere`,
  },
  list: VIEW_OPTIONS_LIST,
};

/** Only there when it has the focus: swiping pages, but not with a keyboard or a reader. */
const skipButton =
  'sr-only focus:not-sr-only focus:absolute focus:start-0 focus:top-0 focus:z-10 focus:min-h-11 focus:rounded-full focus:border focus:border-border focus:bg-background focus:px-4';

/**
 * Opens the year at the month of its date. FullCalendar (7.2) scrolls there before the months
 * have their width, at times, takes that scroll for the person's own and does not scroll again:
 * a year of one column then stays months too early. So once more, when the month has its width.
 */
function scrollToMonth({
  view,
  el,
}: {
  view: { type: string; calendar: CalendarApi };
  el: HTMLElement;
}) {
  if (view.type !== 'multiMonthYear') return;
  const month = el.querySelector(`[data-date="${berlinDay(view.calendar.getDate()).slice(0, 7)}"]`);
  // FullCalendar's scroller, its list of months and the month's item, which gets the width.
  const item = month?.parentElement;
  const list = item?.parentElement;
  const scroller = list?.parentElement;
  if (!item || !list || !scroller) return;
  const observer = new ResizeObserver(() => {
    if (!item.style.width) return;
    observer.disconnect();
    scroller.scrollTop = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
  });
  observer.observe(item);
}

/**
 * FullCalendar names the link over a day „21. Dezember 2026“ and has no option for it. It shows
 * „Mo. 21“, and the spoken name has to contain that (WCAG 2.5.3).
 */
function nameDayWithWeekday({ el, weekdayText }: { el: HTMLElement; weekdayText: string }) {
  const link = el.querySelector('[role="link"][aria-label]');
  const name = link?.getAttribute('aria-label');
  if (!link || !name || !weekdayText || name.startsWith(weekdayText)) return;
  link.setAttribute('aria-label', `${weekdayText} ${name}`);
}

/** FullCalendar hands over a day as „21. Dezember 2026“, but a month of the year as „2026-12“. */
const navLinkHintIn = (locale: string) => {
  const monthName = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (text: string) =>
    `Gehe zu ${/^\d{4}-\d{2}$/.test(text) ? monthName.format(new Date(text)) : text}`;
};
const NAV_LINK_HINTS = { 'de-DE': navLinkHintIn('de-DE'), 'de-AT': navLinkHintIn('de-AT') };

function eventContent(info: EventDisplayInfo, projectOf?: ProjectOf) {
  const { event, timeText, timeClass, titleClass, view, isShort } = info;
  const isList = view.type.startsWith('list');
  const { entry, project, calendar, origin } = entryOrigin(event, projectOf);
  const { name, Icon } = SOURCES[entry.source];
  // A line of its own, so a long title does not cut it off. A short block of the time grid has
  // no room for one, and the list has room beside the title.
  const isInTimeGrid = view.type.startsWith('timeGrid') && !event.allDay;
  const isTallBlock = isInTimeGrid && !isShort;
  const isBelow = !!origin && !isList && (!isInTimeGrid || isTallBlock);
  // A narrow column has room for the icon or for the title.
  const isNarrow = info.isNarrow && !isList;
  // There a block of the time grid goes down instead: the words wrap.
  const isWrapped = isNarrow && isTallBlock;
  const line = isWrapped
    ? 'hyphens-auto break-words whitespace-normal'
    : 'overflow-hidden text-ellipsis whitespace-nowrap';
  // Cut with an ellipsis; the whole title stays in the tooltip and for screen readers.
  const title = (
    <div
      className={cn(
        !isBelow && !isTallBlock && titleClass,
        'min-w-0',
        line,
        isList && 'max-md:line-clamp-2 max-md:w-full max-md:whitespace-normal'
      )}
      title={origin ? `${event.title} · ${origin}` : event.title}
    >
      {!isNarrow && <Icon aria-hidden className="me-1 inline size-[1.1em] align-[-0.15em]" />}
      <span className="sr-only">
        {name}
        {project && `, Projekt ${project}`}
        {calendar && `, Kalender ${calendar}`}:{' '}
      </span>
      {event.title}
      {/* A colour may be shared, so the name is written out. */}
      {origin && !isBelow && (
        <span aria-hidden className={cn(isList && 'text-muted-foreground')}>
          {' '}
          · {origin}
        </span>
      )}
    </div>
  );
  const time = timeText && (
    <div
      className={
        isWrapped
          ? // The grid says it already, and the title needs the room.
            'sr-only'
          : isTallBlock
            ? cn('pt-0.5', line)
            : cn(timeClass, isList && 'max-md:w-full max-md:max-w-none')
      }
    >
      {timeText}
    </div>
  );
  return (
    <>
      {!isTallBlock && time}
      {isBelow || isTallBlock ? (
        // FullCalendar keeps what has the title's class in sight while a tall block scrolls: all
        // the lines in one, or they slide over each other.
        <div className={cn(titleClass, 'min-w-0')}>
          {title}
          {isBelow && (
            <div aria-hidden className={line}>
              {origin}
            </div>
          )}
          {isTallBlock && time}
        </div>
      ) : (
        title
      )}
    </>
  );
}

function subscriptionProblem({ name, status }: CalendarView['subscriptions'][number]): string[] {
  if (status === 'unavailable') return [`${name} ist gerade nicht lesbar.`];
  if (status === 'incomplete') {
    return [`${name} ist gerade nicht vollständig. Einige Termine fehlen vielleicht.`];
  }
  return [];
}

export interface CalendarSurfaceProps {
  /** What the page is about. */
  main: Feed;
  /** Every calendar of the page, in the order of the sidebar. */
  calendars: PageCalendar[];
  /** Calendars the page does not know yet, or could not find out about. */
  unknown?: { isPending: boolean; problems: string[]; retry: () => void };
  /** The calendar the page is about does not exist, or not for this person. */
  onMissing?: (message: string) => void;
  initialView: string;
  initialDate: string | null;
  layout: CalendarLayout;
  /** `YYYY-MM-DD` the calendar is at; the day chosen in the phone's month. */
  day: string;
  /** The calendar was moved to a chosen day. */
  onDay: (day: string) => void;
  /** Every answer about the page's own feed; has to stay the same function. */
  onView?: (view: CalendarView) => void;
  onShow: (view: string, date: Date) => void;
  /** Counts up when the page changed something the server answers: it asks again. */
  revision?: number;
  /** An appointment the server has just written or deleted. */
  change?: EventChange | null;
  /** `YYYY-MM-DD` to move to. */
  goto?: string | null;
  /** A selection stays painted while this is true. */
  isEntering?: boolean;
  /** The project of an entry that stands in no calendar of that project. */
  projectOf?: ProjectOf;
  /** An appointment was clicked. */
  onOpenEvent: (id: string) => void;
  /** A free day or time was clicked, or a range dragged. */
  onSelect: (times: EventTimes) => void;
  /** What stands above the calendar below the desktop. */
  header?: (calendar: CalendarHandle) => ReactNode;
  /** What lies over its foot there. */
  footer?: (calendar: CalendarHandle) => ReactNode;
  /** What stands beside the calendar, with what is known about the shown range. */
  sidebar: (calendar: CalendarHandle) => ReactNode;
}

export interface CalendarHandle {
  view: CalendarView | null;
  /** The last known one, so it does not vanish while another range loads. */
  connected: CalendarView['connected'];
  /** `YYYY-MM-DD` */
  gotoDate: (day: string) => void;
  viewName: ViewName;
  changeView: (name: ViewName) => void;
  prev: () => void;
  next: () => void;
}

/**
 * The calendar with what stands beside it; which calendars it shows is up to the page.
 * Fills the height of a flex column.
 */
export function CalendarSurface({
  main,
  calendars,
  unknown,
  onMissing,
  initialView,
  initialDate,
  layout,
  day,
  onDay,
  header,
  footer,
  onView,
  onShow,
  revision = 0,
  change = null,
  goto = null,
  isEntering = false,
  projectOf,
  onOpenEvent,
  onSelect,
  sidebar,
}: CalendarSurfaceProps) {
  // The controller is one stable object that mutates inside; the calendar below has to render
  // again when it changes, which React Compiler would prevent.
  'use no memo';
  const controller = useCalendarController();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState<CalendarView['connected']>(null);
  const [external, setExternal] = useState<{ entry: CalendarEntry; el: HTMLElement } | null>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  /** What the calendar holds, for the lists and dots it does not draw itself. */
  const [events, setEvents] = useState<EventApi[]>([]);
  const isCompact = layout.kind !== 'desktop';
  const viewType = controller.view?.type ?? initialView;
  const viewName = nameOf(viewType) ?? 'woche';
  const isPhoneMonth = layout.kind === 'phone' && viewType === 'dayGridMonth';
  const gotoDate = (chosen: string) => {
    controller.gotoDate(chosen);
    onDay(chosen);
  };
  const changeView = (name: ViewName) =>
    controller.view?.calendar.changeView(viewFor(name, layout.kind));

  // Turned or resized: a view the new layout does not have gives way, at the same date.
  useEffect(() => {
    queueMicrotask(() => {
      const api = controller.view?.calendar;
      if (!api) return;
      const name = nameOf(api.view.type);
      const next = name && viewFor(name, layout.kind);
      if (next && next !== api.view.type) api.changeView(next);
      // Coming from the desktop, `eventsSet` has said nothing yet about what is already there.
      setEvents(api.getEvents());
    });
  }, [layout.kind, controller]);

  const isSwipeable = layout.kind === 'phone' && (isPhoneMonth || viewName === 'dreitage');
  const swipe = useSwipe(
    isSwipeable
      ? (step) => {
          if (!isPhoneMonth) return step > 0 ? controller.next() : controller.prev();
          const month = new Date(`${day.slice(0, 7)}-01T00:00Z`);
          month.setUTCMonth(month.getUTCMonth() + step);
          gotoDate(month.toISOString().slice(0, 10));
        }
      : null
  );

  const locale = useAuthStore((state) => state.locale);
  const readView = useCallback(
    (view: CalendarView) => {
      if (view.connected) setConnected(view.connected);
      onView?.(view);
    },
    [onView]
  );
  const refetch = useCallback(
    (sourceId: string) => controller.view?.calendar.getEventSourceById(sourceId)?.refetch(),
    [controller]
  );
  const { eventSources, feeds, answers } = useFeedSources(main, calendars, readView, refetch);
  const mainError = answers[0]?.error;
  const missing = mainError instanceof ApiError && mainError.status === 404 ? mainError : null;
  useEffect(() => {
    if (missing) onMissing?.(messageOf(missing));
  }, [missing, onMissing]);

  /** Cancels first: a request still on its way from before would answer the new one. */
  const askAgain = useCallback(
    async (keys: string[][]) => {
      for (const queryKey of keys) {
        await queryClient.cancelQueries({ queryKey });
        await queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
      }
      controller.view?.calendar.refetchEvents();
    },
    [queryClient, controller]
  );

  // Appointments can lie in the own calendar and in every project.
  const askForAppointments = useCallback(
    () => askAgain([calendarKeys.mine, calendarKeys.projects]),
    [askAgain]
  );
  const move = useMoveAppointment(() => void askForAppointments());

  // In microtasks: FullCalendar renders at once, which React does not allow within an effect.
  const applied = useRef(change);
  useEffect(() => {
    if (!change || applied.current === change) return;
    applied.current = change;
    queueMicrotask(() => {
      const api = controller.view?.calendar;
      if (!api) return;
      const { id, entry, groupId } = change;
      for (const event of api.getEvents()) {
        if (event.id === `event:${id}`) event.remove();
      }
      if (!entry) return;
      const home = calendars.find(
        (calendar) =>
          calendar.isShown &&
          (!calendar.feed.groupId || calendar.feed.groupId === groupId) &&
          entriesOf(calendar, { entries: [entry] }).length > 0
      );
      if (!home || !api.getEventSourceById(home.id)) return;
      // Tied to its source, so the answer on its way replaces it.
      api.addEvent(toEvent(entry, home.feed.project, home.name ?? null), home.id);
    });
  }, [change, calendars, controller]);

  useEffect(() => {
    if (goto) queueMicrotask(() => controller.view?.calendar.gotoDate(goto));
  }, [goto, controller]);

  useEffect(() => {
    if (!isEntering) queueMicrotask(() => controller.view?.calendar.unselect());
  }, [isEntering, controller]);

  const askedFor = useRef(revision);
  useEffect(() => {
    if (askedFor.current === revision) return;
    askedFor.current = revision;
    void askForAppointments();
  }, [revision, askForAppointments]);

  const retry = () => {
    unknown?.retry();
    void askAgain(feeds.map(({ key }) => key));
  };

  const eventClick = ({
    event,
    el,
    jsEvent,
  }: Pick<EventClickInfo, 'el' | 'jsEvent'> & { event: EventApi }) => {
    const entry = event.extendedProps.entry as CalendarEntry;
    if (!entry.path) return setExternal({ entry, el });
    // With a modifier key the browser opens the link itself.
    if (jsEvent.metaKey || jsEvent.ctrlKey || jsEvent.shiftKey || jsEvent.altKey) return;
    jsEvent.preventDefault();
    if (entry.source !== 'event') return void navigate(entry.path);
    // Opens here; its dialog gives the focus back to what has it now.
    el.focus();
    onOpenEvent(entry.id.slice('event:'.length));
  };

  // A click with a mouse comes through both, one with a finger only as `dateClick`.
  const select = ({ startStr, endStr, allDay }: DateSelectInfo) => {
    if (!swipe.hasSwiped.current) onSelect(newTimes(startStr, endStr, allDay));
  };
  const dateClick = ({ dateStr, allDay }: { dateStr: string; allDay: boolean }) => {
    if (swipe.hasSwiped.current) return;
    // A day of the phone's month is chosen, not filled.
    if (isPhoneMonth) return gotoDate(dateStr.slice(0, 10));
    onSelect(newTimes(dateStr, null, allDay));
  };

  const datesSet = useCallback(
    ({ view }: DatesSetInfo) => onShow(view.type, view.calendar.getDate()),
    [onShow]
  );

  // The feed of the page is always the first.
  const view = answers[0]?.isError ? null : (answers[0]?.data ?? null);
  const problems = feeds.flatMap(({ project }, index) => {
    const answer = answers[index];
    if (answer?.isError) {
      return [
        project
          ? `Der Kalender des Projekts „${project}“ konnte nicht geladen werden.`
          : 'Der Kalender konnte nicht geladen werden.',
      ];
    }
    return (answer?.data?.unavailable ?? []).flatMap((source) => {
      // Subscribed calendars are told one by one; the general sentence only if none is named.
      if (source === 'subscription') {
        const named = (answer?.data?.subscriptions ?? []).flatMap(subscriptionProblem);
        if (named.length > 0) return named;
      }
      return project
        ? `Projekt „${project}“: ${SOURCES[source].unavailable}`
        : SOURCES[source].unavailable;
    });
  });
  problems.push(...(unknown?.problems ?? []));
  const isPending =
    !!unknown?.isPending || answers.some((answer) => !answer.data && !answer.isError);
  // Only the list says by itself that it loads; a year half empty would look complete.
  const isYearLoading = isPending && controller.view?.type === 'multiMonthYear';
  // „All“ only about exactly what the sidebar lists, and only once it is known what that is.
  const listed = listedSources(view, connected);
  const listedKinds = [...listed.own, ...listed.external];
  const isNoneTicked =
    !unknown?.isPending &&
    !unknown?.problems.length &&
    calendars.every(
      ({ kind, calendarId, isShown }) =>
        !isShown || (kind !== null && !calendarId && !listedKinds.includes(kind))
    );
  const isConnectable = calendars.some(({ kind }) => kind === 'google-calendar');
  const isAllHidden = isNoneTicked && (!isConnectable || connected !== null);
  const hiddenNote = isAllHidden ? 'Alle Kalender sind ausgeblendet.' : '';
  useAnnouncement(hiddenNote);
  const loadingNote = isYearLoading ? 'Wird geladen …' : '';
  useAnnouncement(loadingNote);
  // Never „no appointments“ while something is left out: hidden, or not readable.
  const emptyText = isNoneTicked
    ? ''
    : isPending
      ? 'Wird geladen …'
      : problems.length === 0
        ? 'Keine Termine in diesem Zeitraum'
        : '';

  // The dialog has no trigger of its own that Radix could return the focus to.
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    if (external?.el.isConnected) external.el.focus();
    else calendarRef.current?.focus();
  };

  const handle: CalendarHandle = {
    view,
    connected,
    gotoDate,
    viewName,
    changeView,
    prev: () => controller.prev(),
    next: () => controller.next(),
  };

  const today = berlinDay(new Date());
  const activeView = controller.view;
  const gridStart = activeView ? berlinDay(activeView.activeStart) : day;
  const gridEnd = activeView ? berlinDay(activeView.activeEnd) : day;
  const byDay = isCompact ? entriesByDay(events, gridStart, gridEnd) : null;

  const openThreeDays = (date: Date) =>
    controller.view?.calendar.changeView('timeGridThreeDay', date);
  const compactOptions: Partial<EventCalendarProps> | null = byDay && {
    eventsSet: (next) => queueMicrotask(() => setEvents(next)),
    scrollTime: '08:30',
    selectable: !isPhoneMonth,
    // Not an option of a single view: FullCalendar reads it for the calendar as a whole.
    eventDisplay: viewName === 'monat' ? 'block' : 'auto',
    ...(layout.kind === 'phone' && {
      navLinkDayClick: openThreeDays,
      navLinkWeekClick: openThreeDays,
    }),
    // In the phone's month the day is FullCalendar's link: it has the name and the keyboard.
    ...(isPhoneMonth && {
      weekNumbers: false,
      navLinkDayClick: (date: Date) => gotoDate(berlinDay(date)),
      navLinkHint: (text: string, date: Date) => {
        const chosen = berlinDay(date);
        const count = byDay.get(chosen)?.length ?? 0;
        // While loading, or with a calendar missing, nobody can say that there is nothing.
        const isKnown = count > 0 || (!isPending && problems.length === 0);
        const entries = count === 1 ? '1 Eintrag' : `${count} Einträge`;
        return `${text}${isKnown ? `, ${entries}` : ''}${chosen === day ? ', ausgewählt' : ''}`;
      },
      dayCellTopContent: (info) => {
        const date = berlinDay(info.date);
        return (
          <MonthDay
            number={info.dayNumberText.replace('.', '')}
            events={byDay.get(date) ?? []}
            isToday={info.isToday}
            isSelected={date === day}
            isOther={info.isOther}
          />
        );
      },
    }),
    ...(viewName === 'liste' && listDayOptions([...byDay.keys()], day.slice(0, 7), locale)),
  };

  const paint = calendars
    .flatMap(({ id, color }) => (color ? [`${colorVariable(id)}:${colorValue(color)}`] : []))
    .join(';');

  return (
    <>
      {isCompact && header && <div className="-mx-4 max-md:-mx-2">{header(handle)}</div>}
      {isCompact && footer?.(handle)}
      <div className="flex min-h-0 flex-1 flex-col pt-2">
        {/* On the root: FullCalendar puts its „+ more“ popover into the body. */}
        <style data-calendar-colors>{`:root{${paint}}`}</style>
        {/* Above both columns, so the sidebar and the calendar keep a common top. */}
        {problems.length > 0 && (
          <div role="alert" className="mb-4 flex flex-col items-start gap-sm">
            {/* Two calendars may bear the same name. */}
            {[...new Set(problems)].map((problem) => (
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
        <div className="flex min-h-0 flex-1 flex-col gap-2 xl:flex-row xl:gap-4">
          {sidebar(handle)}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
            {/* The calendar takes what is left; on a very low screen the page scrolls instead. */}
            <div
              ref={calendarRef}
              role="region"
              aria-label="Kalender"
              tabIndex={-1}
              className={cn(
                'relative flex-1',
                // The phone's month scrolls in the list below it.
                isPhoneMonth ? 'flex min-h-0 flex-col' : 'min-h-[28rem]',
                // Room for what lies over the foot; lists have it inside.
                isCompact &&
                  !isPhoneMonth &&
                  viewName !== 'liste' &&
                  (layout.kind === 'phone' ? 'pb-22' : layout.isPortrait && 'pb-20')
              )}
            >
              {viewName === 'dreitage' && (
                <>
                  <button type="button" className={skipButton} onClick={() => controller.prev()}>
                    Vorherige 3 Tage
                  </button>
                  <button
                    type="button"
                    className={cn(skipButton, 'focus:start-44')}
                    onClick={() => controller.next()}
                  >
                    Nächste 3 Tage
                  </button>
                </>
              )}
              {loadingNote && (
                // Over the calendar, so nothing moves when it goes.
                <div className="pointer-events-none absolute inset-x-0 top-24 z-10 flex justify-center">
                  <div className="rounded-md border border-border bg-background px-3 py-1 shadow-sm">
                    <WidgetNote>{loadingNote}</WidgetNote>
                  </div>
                </div>
              )}
              <div
                {...swipe.handlers}
                className={cn(
                  // On the desktop the box is not there at all.
                  !isCompact ? 'contents' : isPhoneMonth ? 'shrink-0' : 'h-full',
                  isSwipeable && 'touch-pan-y'
                )}
              >
                <EventCalendar
                  controller={controller}
                  isBare={isCompact}
                  availableViews={isCompact ? COMPACT_VIEW_NAMES : VIEWS}
                  initialView={initialView}
                  {...(initialDate ? { initialDate } : {})}
                  height={isPhoneMonth ? 'auto' : '100%'}
                  // The recordings of a party are mostly later in the day than the default of 6:00.
                  scrollTime="08:00"
                  views={isCompact ? viewsFor(layout) : VIEW_OPTIONS}
                  weekNumbers
                  weekNumberFormat={WEEK_NUMBER}
                  navLinks
                  navLinkHint={NAV_LINK_HINTS[locale]}
                  timeZone="Europe/Berlin"
                  locales={LOCALES}
                  locale={locale === 'de-AT' ? 'de-at' : 'de'}
                  listText="Liste"
                  // The spoken name has to contain the visible one (WCAG 2.5.3); the German
                  // defaults say „Wochenansicht“ for „Woche“ and „Diese Woche“ for „Heute“.
                  todayHint="Heute"
                  viewHint="$0"
                  nowIndicator
                  dayMaxEvents
                  columnEventTitleSticky
                  eventInteractive
                  eventSources={eventSources}
                  // One slow calendar does not hold back the others.
                  progressiveEventRendering
                  eventContent={(info: EventDisplayInfo) =>
                    isCompact
                      ? compactContent(info, layout, projectOf)
                      : eventContent(info, projectOf)
                  }
                  eventClick={eventClick}
                  selectable
                  // A click in the dialog must not take away what it is about.
                  unselectAuto={false}
                  select={select}
                  dateClick={dateClick}
                  // Dragged between all day and a time, an appointment takes the default length.
                  forceEventDuration
                  eventDrop={move}
                  eventResize={move}
                  datesSet={datesSet}
                  viewDidMount={scrollToMonth}
                  dayHeaderDidMount={nameDayWithWeekday}
                  noEventsContent={() => <>{emptyText}</>}
                  {...compactOptions}
                />
              </div>
              {isPhoneMonth && (
                <MonthAgenda
                  events={events}
                  selected={day}
                  gridEnd={gridEnd}
                  today={today}
                  locale={locale}
                  emptyText={emptyText && (isPending ? emptyText : 'Nichts geplant')}
                  {...(projectOf && { projectOf })}
                  onOpen={(event, el, jsEvent) => eventClick({ event, el, jsEvent })}
                />
              )}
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
    </>
  );
}
