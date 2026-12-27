/** The FullCalendar options below the desktop; the desktop keeps those of the registry. */
import { type CalendarOptions, type EventDisplayInfo } from '@fullcalendar/react';
import { berlinDay } from '@gruenerator/shared/utils';
import { cn } from '@gruenerator/ui';

import { dayFormats } from './agenda';
import { entryOrigin, EntryRow, type ProjectOf, SOFT_SURFACE, SOFT_TEXT } from './EntryRow';
import { type CalendarLayout } from './layout';
import { SOURCES } from './sources';

const HOUR = 3_600_000;
const CLOCK = { hour: '2-digit', minute: '2-digit' } as const;

/** A block or bar of the grids: the title over as many lines as fit, the time where there is room. */
function blockContent(info: EventDisplayInfo, layout: CalendarLayout, projectOf?: ProjectOf) {
  const { event, view } = info;
  const { entry, project, calendar, origin } = entryOrigin(event, projectOf);
  const isMonth = view.type === 'dayGridMonth';
  const isTimed = !event.allDay;
  const isHourLong = isTimed && !!event.start && !!event.end && +event.end - +event.start >= HOUR;
  const start = isMonth && isTimed ? info.timeText.split(/\s*[–-]\s*/)[0] : null;
  const lines =
    layout.kind === 'tablet' && layout.isPortrait && (isMonth || isTimed)
      ? 'line-clamp-3'
      : 'line-clamp-2';
  return (
    <div
      className="min-w-0 w-full text-[13px] leading-4"
      title={origin ? `${event.title} · ${origin}` : event.title}
    >
      {start && <div className="font-bold">{start}</div>}
      <div
        className={cn(
          'hyphens-auto break-words whitespace-normal',
          lines,
          !isMonth && isHourLong && 'font-bold'
        )}
      >
        <span className="sr-only">
          {SOURCES[entry.source].name}
          {project && `, Projekt ${project}`}
          {calendar && `, Kalender ${calendar}`}:{' '}
        </span>
        {event.title}
      </div>
      {!isMonth && info.timeText && (
        <div className={cn(!isHourLong && 'sr-only')}>{info.timeText.replace(/ Uhr$/, '')}</div>
      )}
    </div>
  );
}

export function compactContent(
  info: EventDisplayInfo,
  layout: CalendarLayout,
  projectOf?: ProjectOf
) {
  if (info.view.type.startsWith('list')) {
    return (
      <EntryRow
        event={info.event}
        timeText={info.event.allDay ? '' : info.timeText.replace(/ Uhr$/, '')}
        {...(projectOf && { projectOf })}
        isWide={layout.kind === 'tablet'}
      />
    );
  }
  return blockContent(info, layout, projectOf);
}

const soft: CalendarOptions = {
  blockEventClass: cn('group relative overflow-hidden rounded-lg border-transparent', SOFT_SURFACE),
  blockEventInnerClass: SOFT_TEXT,
  rowEventClass: (info) =>
    cn('mb-[3px] border-0', info.isStart && 'ms-0.5', info.isEnd && 'me-0.5'),
  rowEventInnerClass: 'px-1.5 py-1 text-start',
  columnEventClass: 'mx-px mb-px border-0 ring-1 ring-background',
  columnEventInnerClass: 'flex flex-col p-1 text-start',
};

/** The day of a column of the time grid. */
const timeGrid: CalendarOptions = {
  ...soft,
  slotDuration: '01:00',
  snapDuration: '00:30',
  slotHeaderInterval: '01:00',
  slotHeaderFormat: CLOCK,
  slotHeaderInnerClass: (info) =>
    cn(
      'relative -top-2.5 w-11 pe-1 text-end text-[13px] leading-[18px] text-muted-foreground',
      info.isFirst && 'invisible'
    ),
  slotHeaderClass: 'w-12 justify-end border-0',
  slotHeaderDividerClass: 'border-0',
  slotLaneClass: 'border-x-0 border-b-0 border-t border-border',
  dayLaneClass: 'border-y-0 border-e-0 border-s border-border',
  allDayDividerClass: 'border-b border-border',
  // The column is too narrow for „Ganztägig“; the row above the hours says it.
  allDayText: '',
  dayHeaderClass: 'border-0!',
  // Three day-long entries, then „+2“.
  dayMaxEvents: 3,
  moreLinkText: (count: number) => `+${count}`,
  dayHeaderInnerClass: 'group flex flex-col items-center gap-[3px] py-1 outline-none',
  dayHeaderContent: (info) => (
    <>
      <div className="text-[13px] leading-[18px] text-muted-foreground">{info.weekdayText}</div>
      <div
        className={cn(
          'grid size-[38px] place-items-center rounded-full text-xl leading-none',
          info.isToday && 'bg-chart-1/50',
          info.hasNavLink && 'group-focus-visible:outline-3 outline-ring/50'
        )}
      >
        {info.dayNumberText}
      </div>
    </>
  ),
};

const list: CalendarOptions = {
  listDayAltFormat: false,
  listDaysClass: 'px-2 pb-24',
  listDayBodyClass: 'flex min-w-0 grow flex-col gap-1',
  listItemEventClass: 'group w-full cursor-pointer rounded-md hover:bg-hover-alt',
  listItemEventBeforeClass: 'hidden',
  listItemEventInnerClass: 'w-full min-w-0',
  noEventsClass: 'grow flex flex-col items-center justify-center',
  noEventsInnerClass: 'py-15',
};

/**
 * The day beside the entries of the list view, with the month's name above the first day of
 * another month. `days` are those listed, `shownMonth` is `YYYY-MM` of the shown date.
 */
export function listDayOptions(
  days: string[],
  shownMonth: string,
  locale: string
): Pick<
  CalendarOptions,
  'listDayClass' | 'listDayHeaderClass' | 'listDayHeaderInnerClass' | 'listDayHeaderContent'
> {
  const format = dayFormats(locale);
  const headsMonth = (day: string) => {
    const before = days[days.indexOf(day) - 1];
    return day.slice(0, 7) !== (before?.slice(0, 7) ?? shownMonth);
  };
  return {
    listDayClass: (info) =>
      cn(
        'relative flex flex-row items-start gap-3 border-b border-border py-3',
        headsMonth(berlinDay(info.date)) && 'pt-12'
      ),
    // The registry's classes are appended to, not replaced. Not positioned: the month's name
    // is placed against the whole day.
    listDayHeaderClass: 'static! flex w-10! max-w-none! shrink-0 flex-col! items-center p-0!',
    listDayHeaderInnerClass: 'flex h-auto! w-full! flex-col! items-center gap-0.5 px-0!',
    listDayHeaderContent: (info) => {
      const day = berlinDay(info.date);
      return (
        <>
          {headsMonth(day) && (
            <h2 className="absolute start-0 top-4 m-0 text-base font-bold whitespace-nowrap">
              {format.month(day)}
            </h2>
          )}
          <span className="text-[13px] leading-4 text-muted-foreground">{format.weekday(day)}</span>
          <span
            className={cn(
              'grid size-9 place-items-center rounded-full text-xl leading-none',
              info.isToday && 'bg-chart-1/50'
            )}
          >
            {format.day(day)}
          </span>
        </>
      );
    },
  };
}

/** The views FullCalendar does not have. Every layout knows them: a resize changes into them. */
export const OWN_VIEWS = {
  timeGridThreeDay: { type: 'timeGrid', duration: { days: 3 } },
  listWeeks: { type: 'list', duration: { weeks: 6 } },
} as const;

/** Constant: a new object would make FullCalendar set the option again. */
export const COMPACT_VIEWS = {
  phone: {
    ...OWN_VIEWS,
    timeGrid: { ...timeGrid, slotMinHeight: 66 },
    dayGridMonth: {
      fixedWeekCount: false,
      // The days are the month: entries stand in the list below.
      // Hidden rather than limited: counted entries would become „+n“.
      eventClass: 'hidden!',
      dayMaxEvents: false,
      dayHeaderFormat: { weekday: 'short' },
      dayHeaderClass: 'border-0',
      dayHeaderInnerClass: 'text-[13px] leading-6 text-muted-foreground',
      dayHeaderContent: (info) => info.text,
      dayHeaderRowClass: 'border-0',
      dayRowClass: 'border-0',
      dayCellClass: 'border-0',
      dayCellTopClass: 'flex justify-center',
      // The registry's round, tinted number link: here it only wraps the day's picture.
      dayCellTopInnerClass: 'm-0! h-auto! w-full! rounded-lg! bg-transparent!',
      dayCellBottomClass: 'hidden',
    },
    list,
  },
  tabletLandscape: {
    ...OWN_VIEWS,
    timeGrid: { ...timeGrid, slotMinHeight: 66 },
    dayGridMonth: {
      ...soft,
      eventTimeFormat: CLOCK,
      fixedWeekCount: false,
      dayMaxEvents: 3,
      moreLinkText: (count) => `+${count}`,
      weekNumberFormat: { week: 'numeric' },
      dayCellClass: 'border-x-0! border-b-0! border-t! border-solid! border-border!',
      // The week numbers get a column of their own, inside the rows: their scroller clips.
      dayRowClass: 'border-0 ps-8',
      dayHeaderRowClass: 'border-0 ps-8',
      dayHeaderClass: 'border-0',
      inlineWeekNumberClass:
        'start-0! top-3! w-8! justify-center bg-transparent! px-0! text-[13px]! text-muted-foreground',
    },
    list,
  },
} satisfies Record<string, CalendarOptions['views']>;

export const viewsFor = ({ kind, isPortrait }: CalendarLayout) => {
  if (kind === 'phone') return COMPACT_VIEWS.phone;
  return isPortrait ? PORTRAIT_VIEWS : COMPACT_VIEWS.tabletLandscape;
};

const PORTRAIT_VIEWS = {
  ...COMPACT_VIEWS.tabletLandscape,
  timeGrid: { ...timeGrid, slotMinHeight: 90 },
};
