// From https://shadcn-registry.fullcalendar.io/monarch-event-calendar.json (7.2.0). Changes: import paths, `Button`, `Tabs*` and `cn` from @gruenerator/ui, opted out of React Compiler, the view tabs name no panel and mark the initial view before the calendar is there, the title wraps on narrow screens.
import { type CalendarController } from '@fullcalendar/react';
import { Button, Tabs, TabsList, TabsTrigger, cn } from '@gruenerator/ui';

import { EventCalendarNextIcon, EventCalendarPrevIcon } from './event-calendar-icons';

export interface EventCalendarToolbarProps {
  className?: string;
  controller: CalendarController;
  availableViews: string[];
  /** Marked until the calendar below says which view it shows. */
  initialView?: string;
  addButton?: {
    isPrimary?: boolean;
    text?: string;
    hint?: string;
    click?: (ev: MouseEvent) => void;
  };
}

export function EventCalendarToolbar({
  className,
  controller,
  availableViews,
  initialView = availableViews[0],
  addButton,
}: EventCalendarToolbarProps) {
  // The controller is one stable object that mutates inside; React Compiler would cache
  // what we read from it forever.
  'use no memo';
  const buttons = controller.getButtonState();

  return (
    <div className={cn('flex items-center justify-between flex-wrap gap-3', className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {addButton && (
          <Button onClick={(ev) => addButton.click?.(ev.nativeEvent)} aria-label={addButton.hint}>
            {addButton.text}
          </Button>
        )}
        <Button
          onClick={() => controller.today()}
          aria-label={buttons.today.hint}
          variant="outline"
        >
          {buttons.today.text}
        </Button>
        <div className="flex items-center">
          <Button
            onClick={() => controller.prev()}
            disabled={buttons.prev.isDisabled}
            aria-label={buttons.prev.hint}
            variant="ghost"
            size="icon"
          >
            <EventCalendarPrevIcon />
          </Button>
          <Button
            onClick={() => controller.next()}
            disabled={buttons.next.isDisabled}
            aria-label={buttons.next.hint}
            variant="ghost"
            size="icon"
          >
            <EventCalendarNextIcon />
          </Button>
        </div>
        <div className="text-xl">{controller.view?.title}</div>
      </div>
      <Tabs value={controller.view?.type ?? initialView}>
        <TabsList>
          {availableViews.map((availableView) => (
            <TabsTrigger
              key={availableView}
              value={availableView}
              // There is no panel per tab: the calendar below is the one for all of them.
              aria-controls={undefined}
              onClick={() => controller.changeView(availableView)}
              aria-label={buttons[availableView]?.hint}
            >
              {buttons[availableView]?.text}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}
