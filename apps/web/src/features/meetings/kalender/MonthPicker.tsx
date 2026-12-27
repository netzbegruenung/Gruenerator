import { cn, Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';
import { PiCaretLeft, PiCaretRight } from 'react-icons/pi';

const pad = (month: number) => String(month + 1).padStart(2, '0');
const arrow =
  'grid size-11 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground hover:bg-hover-alt';

/** A year of months in place of the year view, which there is no room for below the desktop. */
export function MonthPicker({
  day,
  locale,
  onPick,
  children,
}: {
  /** The shown day, `YYYY-MM-DD`; its month is marked. */
  day: string;
  locale: string;
  /** The first of the chosen month. */
  onPick: (day: string) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const longMonth = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        if (open) setYear(Number(day.slice(0, 4)));
        setOpen(open);
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" aria-label="Monat wählen" className="rounded-2xl p-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Voriges Jahr"
            className={arrow}
            onClick={() => setYear(year - 1)}
          >
            <PiCaretLeft aria-hidden className="size-5" />
          </button>
          <span aria-live="polite" className="text-lg font-bold">
            {year}
          </span>
          <button
            type="button"
            aria-label="Nächstes Jahr"
            className={arrow}
            onClick={() => setYear(year + 1)}
          >
            <PiCaretRight aria-hidden className="size-5" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, index) => {
            const first = `${year}-${pad(index)}-01`;
            const isShown = first.slice(0, 7) === day.slice(0, 7);
            return (
              <button
                key={first}
                type="button"
                aria-label={longMonth.format(new Date(first))}
                {...(isShown && { 'aria-current': 'date' as const })}
                onClick={() => {
                  setOpen(false);
                  onPick(first);
                }}
                className={cn(
                  'h-12 cursor-pointer rounded-full border-none p-0 font-[inherit] text-base',
                  isShown
                    ? 'bg-primary-600 text-white'
                    : 'bg-transparent text-foreground hover:bg-hover-alt'
                )}
              >
                {month.format(new Date(first))}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
