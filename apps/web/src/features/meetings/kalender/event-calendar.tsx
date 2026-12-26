// From https://shadcn-registry.fullcalendar.io/monarch-event-calendar.json (7.2.0). Changes: import paths, `cn` from @gruenerator/ui, no multimonth plugin and view, opted out of React Compiler.
import { type CalendarOptions, useCalendarController } from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import { cn } from '@gruenerator/ui';

import { EventCalendarCloseIcon } from './event-calendar-icons';
import { EventCalendarToolbar } from './event-calendar-toolbar';
import { EventCalendarViews } from './ui/event-calendar-views';

const plugins = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const defaultAvailableViews = ['dayGridMonth', 'timeGridWeek', 'timeGridDay', 'listWeek'];
const navLinkDayClick = 'timeGridDay';
const navLinkWeekClick = 'timeGridWeek';

export interface EventCalendarProps extends Omit<
  CalendarOptions,
  'class' | 'className' | 'headerToolbar' | 'footerToolbar'
> {
  className?: string;
  availableViews?: string[];
  addButton?: {
    isPrimary?: boolean;
    text?: string;
    hint?: string;
    click?: (ev: MouseEvent) => void;
  };
}

export function EventCalendar({
  availableViews = defaultAvailableViews,
  addButton,
  className,
  height,
  contentHeight,
  direction,
  plugins: userPlugins = [],
  ...restOptions
}: EventCalendarProps) {
  // The controller is one stable object that mutates inside; React Compiler would cache
  // what we read from it forever.
  'use no memo';
  const controller = useCalendarController();

  const hasBorderX = !(restOptions.borderlessX ?? restOptions.borderless);
  const hasBorderTop = !(restOptions.borderlessTop ?? restOptions.borderless);
  const hasBorderBottom = !(restOptions.borderlessBottom ?? restOptions.borderless);
  const isHeightAuto = height === 'auto' || contentHeight === 'auto';

  return (
    <div
      className={cn(
        className,
        'flex flex-col bg-background',
        hasBorderX && 'border-x',
        hasBorderTop && 'border-t',
        hasBorderBottom && 'border-b',
        hasBorderTop && hasBorderX && 'rounded-t-lg',
        hasBorderBottom && hasBorderX && 'rounded-b-lg',
        !isHeightAuto && 'overflow-hidden'
      )}
      style={{ height }}
      dir={direction === 'rtl' ? 'rtl' : undefined}
    >
      <EventCalendarToolbar
        className="p-4"
        controller={controller}
        availableViews={availableViews}
        addButton={addButton}
      />
      <div className="grow min-h-0">
        <EventCalendarViews
          controller={controller}
          height={isHeightAuto ? 'auto' : height !== undefined ? '100%' : contentHeight}
          initialView={availableViews[0]}
          navLinkDayClick={navLinkDayClick}
          navLinkWeekClick={navLinkWeekClick}
          plugins={[...plugins, ...userPlugins]}
          popoverCloseContent={() => <EventCalendarCloseIcon />}
          {...restOptions}
        />
      </div>
    </div>
  );
}
