import { type CalendarEntry } from '@gruenerator/contracts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@gruenerator/ui';

import { useAuthStore } from '../../../stores/authStore';

import { SOURCES } from './sources';

const DAY: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
};

export function when(
  { allDay, start, end }: Pick<CalendarEntry, 'allDay' | 'start' | 'end'>,
  locale: string
): string {
  if (!allDay) {
    const times = new Intl.DateTimeFormat(locale, {
      ...DAY,
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Berlin',
    });
    return times.formatRange(new Date(start), new Date(end));
  }
  const days = new Intl.DateTimeFormat(locale, { ...DAY, timeZone: 'UTC' });
  // The end of an all-day entry is the first day after it.
  const last = new Date(Date.parse(end) - 86_400_000);
  return days.formatRange(new Date(start), last < new Date(start) ? new Date(start) : last);
}

/** What the calendar knows about an entry of another calendar; there is no page to open. */
export function ExternalEntryDialog({
  entry,
  onClose,
  onCloseAutoFocus,
}: {
  entry: CalendarEntry;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const locale = useAuthStore((state) => state.locale);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle className="break-words">{entry.title}</DialogTitle>
          <DialogDescription>{when(entry, locale)}</DialogDescription>
        </DialogHeader>
        <p className="m-0 text-sm text-muted-foreground">{SOURCES[entry.source].name}</p>
      </DialogContent>
    </Dialog>
  );
}
