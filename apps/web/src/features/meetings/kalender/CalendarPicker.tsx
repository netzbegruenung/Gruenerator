import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@gruenerator/ui';
import { type ReactNode } from 'react';

import { type CalendarGroup, CalendarGroups } from './CalendarSidebar';

/** The calendars of the page: a sheet from below on a phone, a popover on a tablet. */
export function CalendarPicker({
  isSheet,
  isOpen,
  onOpenChange,
  groups,
  children,
}: {
  isSheet: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  groups: CalendarGroup[];
  /** The button that opens it. */
  children: ReactNode;
}) {
  if (isSheet) {
    return (
      <Sheet open={isOpen} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{children}</SheetTrigger>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          className="max-h-[85dvh] gap-2 overflow-y-auto rounded-t-3xl px-4 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
        >
          <div aria-hidden className="mx-auto h-[5px] w-10 shrink-0 rounded-full bg-border" />
          <SheetTitle className="sr-only">Kalenderauswahl</SheetTitle>
          <CalendarGroups groups={groups} />
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Kalenderauswahl"
        className="flex max-h-(--radix-popover-content-available-height) w-80 flex-col gap-2 overflow-y-auto rounded-2xl py-3"
        collisionPadding={16}
        // A dialog started from here lies above; reaching into it must not close the selection,
        // or the button to give the focus back to is gone.
        onInteractOutside={(event) => {
          if ((event.target as Element).closest('[role="dialog"], [role="alertdialog"]')) {
            event.preventDefault();
          }
        }}
      >
        <CalendarGroups groups={groups} />
      </PopoverContent>
    </Popover>
  );
}
