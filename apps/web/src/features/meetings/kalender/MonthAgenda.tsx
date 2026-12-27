import { type EventApi } from '@fullcalendar/react';
import { type CalendarEntry } from '@gruenerator/contracts';
import { cn, WidgetNote } from '@gruenerator/ui';
import { type MouseEvent, type ReactNode } from 'react';

import { dayFormats, entriesByDay } from './agenda';
import { eventColor, EntryRow, type ProjectOf } from './EntryRow';
import { berlinWall } from './eventTimes';

const DOTS = 3;

/**
 * A day of the phone's month: its number, and a dot for each of its first entries. Only a
 * picture: FullCalendar's link around it names the day and chooses it.
 */
export function MonthDay({
  number,
  events,
  isToday,
  isSelected,
  isOther,
}: {
  number: string;
  events: EventApi[];
  isToday: boolean;
  isSelected: boolean;
  isOther: boolean;
}) {
  return (
    <span className="flex h-[50px] w-full flex-col items-center justify-center gap-0.5">
      <span
        className={cn(
          'grid size-[34px] place-items-center rounded-full text-[17px] leading-none',
          isSelected
            ? 'bg-primary-600 text-white'
            : isToday
              ? 'bg-chart-1/50 text-foreground'
              : isOther
                ? 'text-muted-foreground'
                : 'text-foreground'
        )}
      >
        {number}
      </span>
      <span className="flex h-1.5 gap-[3px]">
        {events.slice(0, DOTS).map((event) => (
          <span
            key={event.id}
            data-dot
            className="size-1.5 rounded-full"
            style={{ background: eventColor(event) }}
          />
        ))}
      </span>
    </span>
  );
}

const time = (event: EventApi) =>
  event.allDay
    ? ''
    : [event.start, event.end]
        .flatMap((instant) => (instant ? [berlinWall(instant).slice(11, 16)] : []))
        .join('–');

/** The entries from the chosen day to the end of the month's grid. */
export function MonthAgenda({
  events,
  selected,
  gridEnd,
  today,
  locale,
  emptyText,
  projectOf,
  onOpen,
}: {
  events: EventApi[];
  selected: string;
  /** The first day the grid no longer shows. */
  gridEnd: string;
  today: string;
  locale: string;
  /** Said for a chosen day without entries; empty while that cannot be said. */
  emptyText: string;
  projectOf?: ProjectOf;
  onOpen: (event: EventApi, el: HTMLElement, jsEvent: globalThis.MouseEvent) => void;
}) {
  const format = dayFormats(locale);
  const days = entriesByDay(events, selected, gridEnd);
  const listed = [selected, ...[...days.keys()].filter((day) => day !== selected)];
  return (
    <div className="min-h-32 flex-1 overflow-y-auto border-t border-border px-2 pb-28">
      <ul className="m-0 list-none p-0">
        {listed.map((day, index) => {
          const month = day.slice(0, 7);
          const isNewMonth = month !== (listed[index - 1] ?? selected).slice(0, 7);
          const entries = days.get(day) ?? [];
          return (
            <li key={day}>
              {isNewMonth && (
                <h2 className="m-0 pt-5 pb-1 text-base font-bold text-foreground">
                  {format.month(day)}
                </h2>
              )}
              <div className="flex gap-3 border-b border-border py-3">
                <div className="flex w-10 shrink-0 flex-col items-center gap-0.5">
                  <span className="text-[13px] leading-4 text-muted-foreground">
                    {format.weekday(day)}
                  </span>
                  <span
                    className={cn(
                      'grid size-9 place-items-center rounded-full text-xl leading-none',
                      day === today && 'bg-chart-1/50'
                    )}
                  >
                    {format.day(day)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {entries.map((event) => (
                    <AgendaLink
                      key={event.id}
                      event={event}
                      onClick={(e) => onOpen(event, e.currentTarget, e.nativeEvent)}
                    >
                      <EntryRow
                        event={event}
                        timeText={time(event)}
                        {...(projectOf && { projectOf })}
                        isWide={false}
                      />
                    </AgendaLink>
                  ))}
                  {entries.length === 0 && emptyText && (
                    <div className="flex min-h-13 items-center">
                      <WidgetNote>{emptyText}</WidgetNote>
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A link where the app can open the entry, else a button for its dialog. */
function AgendaLink({
  event,
  onClick,
  children,
}: {
  event: EventApi;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  const { path } = event.extendedProps.entry as CalendarEntry;
  const className =
    'flex min-h-13 w-full cursor-pointer rounded-md border-none bg-transparent p-0 text-inherit no-underline font-[inherit] hover:bg-hover-alt';
  return path ? (
    <a href={path} className={className} onClick={onClick}>
      {children}
    </a>
  ) : (
    <button type="button" className={className} onClick={onClick}>
      {children}
    </button>
  );
}
