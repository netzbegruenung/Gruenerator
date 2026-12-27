import { Checkbox, Collapsible, CollapsibleContent, CollapsibleTrigger } from '@gruenerator/ui';
import { type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { PiCaretDown, PiDotsThree } from 'react-icons/pi';

import { ActionMenu, type MenuAction } from '../../../components/common/ActionMenu';

import { useCalendarStore } from './calendarStore';
import { colorValue, type CalendarColor } from './colors';

export interface SidebarCalendar {
  id: string;
  name: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** The colour of its entries; null: never ticked, so it has none yet. */
  color: CalendarColor | null;
  isUnreadable: boolean;
  /** Read, but some entries may be missing. */
  isIncomplete?: boolean;
  /** A project: off until it is ticked. */
  isOptIn?: boolean;
  /** What can be done with it. */
  actions: MenuAction[];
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
  actions,
}: SidebarCalendar) {
  const isShown = useCalendarStore((state) =>
    isOptIn ? state.projects.includes(id) : !state.hidden.includes(id)
  );
  const setShown = useCalendarStore((state) => (isOptIn ? state.setProjectShown : state.setShown));
  const toggle = (
    <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-widget text-foreground max-md:min-h-11">
      <Checkbox
        checked={isShown}
        onCheckedChange={(checked) => setShown(id, checked === true)}
        className="border-2 border-(--calendar) data-[state=checked]:border-(--calendar) data-[state=checked]:bg-(--calendar)"
        style={
          { '--calendar': color ? colorValue(color) : 'var(--grey-text-val)' } as CSSProperties
        }
      />
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 hyphens-auto break-words">
        {name}
        {(isUnreadable || isIncomplete) && (
          <span className="block text-sm text-muted-foreground">
            {isUnreadable ? 'nicht lesbar' : 'unvollständig'}
          </span>
        )}
      </span>
    </label>
  );
  return (
    <div className="flex items-center gap-1">
      {toggle}
      <ActionMenu actions={actions}>
        <button
          type="button"
          aria-label={`Aktionen für ${name}`}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground hover:bg-hover-alt"
        >
          <PiDotsThree aria-hidden className="size-5" />
        </button>
      </ActionMenu>
    </div>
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
    const all = groups.flatMap(({ calendars }) => calendars);
    return (
      <div
        role="group"
        aria-label="Kalenderauswahl"
        // One row that scrolls to the side, so the calendar keeps its room.
        // The padding keeps focus rings from being cut off where it scrolls.
        className="-m-1 flex shrink-0 items-center gap-x-2 overflow-x-auto p-1 whitespace-nowrap *:shrink-0"
      >
        {/* There can be many projects; the other calendars would stand far behind them. */}
        {[...all.filter((c) => !c.isOptIn), ...all.filter((c) => c.isOptIn)].map((calendar) => (
          <CalendarToggle key={calendar.id} {...calendar} />
        ))}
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
