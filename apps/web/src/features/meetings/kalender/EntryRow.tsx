import { type EventApi } from '@fullcalendar/react';
import { type CalendarEntry } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { type CSSProperties } from 'react';

import { colorVariable } from './feedSources';
import { SOURCES } from './sources';

/**
 * Below the desktop a surface is a light tint of the calendar's colour, not the colour itself;
 * both read `--fc-event-color`.
 */
export const SOFT_SURFACE =
  'bg-[color-mix(in_oklab,var(--fc-event-color)_14%,var(--background))] dark:bg-[color-mix(in_oklab,var(--fc-event-color)_35%,var(--background))]';
export const SOFT_TEXT =
  'text-[color-mix(in_oklab,var(--fc-event-color)_75%,black)] dark:text-[color-mix(in_oklab,var(--fc-event-color)_35%,white)]';

/**
 * Not by `event.source`: what we list ourselves outlives its source for a moment, when a
 * calendar is unticked, and then `event.source.id` throws (FullCalendar 7.2).
 */
export const eventColor = (event: EventApi) =>
  `var(${colorVariable(event.extendedProps.calendarId as string)}, var(--calendar-grey))`;

export type ProjectOf = (entry: CalendarEntry) => string | null;

/** What an entry is and where it stands, in words: the colour alone says that to nobody. */
export function entryOrigin(event: EventApi, projectOf?: ProjectOf) {
  const entry = event.extendedProps.entry as CalendarEntry;
  // Also said where a project's appointment stands under one of the person's own calendars.
  const project = (event.extendedProps.project as string | null) ?? projectOf?.(entry) ?? null;
  const calendar = event.extendedProps.calendar as string | null;
  return { entry, project, calendar, origin: project ?? calendar };
}

/** The tile, title and second line of an entry, in the list view and below the month. */
export function EntryRow({
  event,
  timeText,
  projectOf,
  isWide,
}: {
  event: EventApi;
  /** Empty for a day-long entry. */
  timeText: string;
  projectOf?: ProjectOf;
  /** The time in a column of its own, as on a tablet. */
  isWide: boolean;
}) {
  const { entry, project, calendar, origin } = entryOrigin(event, projectOf);
  const { name, Icon } = SOURCES[entry.source];
  const time = timeText || 'Ganztägig';
  return (
    <span
      className={cn(
        'flex w-full min-w-0 items-start gap-3 py-1 text-start',
        isWide && 'items-center'
      )}
      title={origin ? `${event.title} · ${origin}` : event.title}
      style={{ '--fc-event-color': eventColor(event) } as CSSProperties}
    >
      <span
        className={cn(
          'mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] text-(--fc-event-color)',
          SOFT_SURFACE
        )}
      >
        <Icon aria-hidden className="size-[1.2rem]" />
      </span>
      {isWide && (
        <span className="w-25 shrink-0 text-[15px] leading-5 text-muted-foreground">{time}</span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="hyphens-auto break-words text-base leading-[22px] text-foreground">
          <span className="sr-only">
            {name}
            {project && `, Projekt ${project}`}
            {calendar && `, Kalender ${calendar}`}:{' '}
          </span>
          {event.title}
        </span>
        <span className="text-sm leading-[19px] text-muted-foreground">
          {!isWide && `${time} · `}
          {origin ?? name}
        </span>
      </span>
    </span>
  );
}
