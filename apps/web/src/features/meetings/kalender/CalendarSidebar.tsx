import { Checkbox, Collapsible, CollapsibleContent, CollapsibleTrigger } from '@gruenerator/ui';
import { type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { PiCaretDown } from 'react-icons/pi';

import { useCalendarStore } from './calendarStore';

export interface SidebarCalendar {
  id: string;
  name: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** The colour of its entries. */
  color: string;
  isUnreadable: boolean;
  /** Read, but some entries may be missing. */
  isIncomplete?: boolean;
  /** A project: off until it is ticked. */
  isOptIn?: boolean;
}

export interface CalendarGroup {
  label: string;
  calendars: SidebarCalendar[];
  note?: ReactNode;
}

function CalendarToggle({
  id,
  name,
  Icon,
  color,
  isUnreadable,
  isIncomplete,
  isOptIn,
}: SidebarCalendar) {
  const isShown = useCalendarStore((state) =>
    isOptIn ? state.projects.includes(id) : !state.hidden.includes(id)
  );
  const setShown = useCalendarStore((state) => (isOptIn ? state.setProjectShown : state.setShown));
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-widget text-foreground max-md:min-h-11">
      <Checkbox
        checked={isShown}
        onCheckedChange={(checked) => setShown(id, checked === true)}
        className="border-2 border-(--calendar) data-[state=checked]:border-(--calendar) data-[state=checked]:bg-(--calendar)"
        style={{ '--calendar': color } as CSSProperties}
      />
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        {name}
        {(isUnreadable || isIncomplete) && (
          <span className="block text-sm text-muted-foreground">
            {isUnreadable ? 'nicht lesbar' : 'unvollständig'}
          </span>
        )}
      </span>
    </label>
  );
}

/** The calendars of the page, in groups that fold; `isCompact` puts all of them in one row. */
export function CalendarGroups({
  groups,
  isCompact = false,
}: {
  groups: CalendarGroup[];
  isCompact?: boolean;
}) {
  if (isCompact) {
    return (
      <div
        role="group"
        aria-label="Kalenderauswahl"
        // Many projects scroll, so the calendar keeps its room.
        className="flex max-h-36 shrink-0 flex-wrap items-center gap-x-4 overflow-y-auto"
      >
        {groups.flatMap(({ calendars }) =>
          calendars.map((calendar) => <CalendarToggle key={calendar.id} {...calendar} />)
        )}
        {groups.map(({ label, note }) => note && <div key={label}>{note}</div>)}
      </div>
    );
  }
  return groups.map(({ label, calendars, note }) => (
    <Collapsible key={label} defaultOpen>
      <h2 className="m-0 text-widget font-bold text-foreground">
        <CollapsibleTrigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 border-none bg-transparent p-0 font-[inherit] text-inherit">
          {label}
          <PiCaretDown
            aria-hidden
            className="size-4 group-data-[state=closed]:-rotate-90 motion-safe:transition-transform"
          />
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent className="flex flex-col">
        {calendars.map((calendar) => (
          <CalendarToggle key={calendar.id} {...calendar} />
        ))}
        {note}
      </CollapsibleContent>
    </Collapsible>
  ));
}
