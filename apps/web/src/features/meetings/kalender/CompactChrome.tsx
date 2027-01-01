/** Header and bottom bar below the desktop. */
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
} from '@gruenerator/shared/components/EditorChrome';
import { cn, Tabs, TabsList, TabsTrigger } from '@gruenerator/ui';
import { type ComponentProps, type ReactNode } from 'react';
import { FiArrowLeft, FiChevronDown, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { PiPlus } from 'react-icons/pi';

import { MonthPicker } from './MonthPicker';
import { type ViewName } from './useCalendarAddress';

export const VIEW_LABELS = {
  phone: [
    ['monat', 'Monat'],
    ['dreitage', '3 Tage'],
    ['liste', 'Liste'],
  ],
  tablet: [
    ['tag', 'Tag'],
    ['woche', 'Woche'],
    ['monat', 'Monat'],
    ['liste', 'Liste'],
  ],
} satisfies Record<string, [ViewName, string][]>;

const button = 'size-11! rounded-full! [&_svg]:size-5!';

export function ViewTabs({
  kind,
  view,
  onView,
  className,
  triggerClassName,
  listClassName,
}: {
  kind: keyof typeof VIEW_LABELS;
  view: ViewName;
  onView: (view: ViewName) => void;
  className?: string;
  triggerClassName?: string;
  listClassName?: string;
}) {
  return (
    <Tabs value={view} className={className}>
      <TabsList
        aria-label="Ansicht"
        className={cn(
          'w-full rounded-full p-0.5 group-data-[orientation=horizontal]/tabs:h-full',
          listClassName
        )}
      >
        {VIEW_LABELS[kind].map(([name, label]) => (
          <TabsTrigger
            key={name}
            value={name}
            // There is no panel per tab: the calendar is the one for all of them.
            aria-controls={undefined}
            onClick={() => onView(name)}
            className={cn('h-full rounded-full', triggerClassName)}
          >
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function CompactHeader({
  name,
  project,
  day,
  today,
  locale,
  onBack,
  onDay,
  steps,
  tabs,
  picker,
  more,
  action,
}: {
  /** „Mein Kalender“ or the project's name; said with the month by the heading. */
  name: string;
  /** The second line under the month; null for „Mein Kalender“. */
  project: string | null;
  /** The shown day, `YYYY-MM-DD`. */
  day: string;
  today: string;
  locale: string;
  onBack: () => void;
  onDay: (day: string) => void;
  /** Back and forth, on a tablet. */
  steps: { prev: () => void; next: () => void } | null;
  tabs: ReactNode;
  picker: ReactNode;
  more: ReactNode;
  /** „Neu“, on a tablet lying down. */
  action: ReactNode;
}) {
  const format = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(value));
  const month = format(day, { month: 'long', year: 'numeric' });
  return (
    <>
      <h1 className="sr-only">
        {name}, {month}
      </h1>
      {/* With large text the header takes a second row instead of running off the screen. */}
      <div className="[&>header]:flex-wrap max-lg:[&>header]:gap-x-0!">
        <FloatingEditorHeader
          inline
          start={
            <>
              <FloatingPill className="min-w-0 gap-0! px-0! lg:px-0.5!">
                {/* Not one step back in history: writing the address counts as a step too. */}
                <PillButton
                  aria-label="Zurück zur Kalender-Liste"
                  className={button}
                  onClick={onBack}
                >
                  <FiArrowLeft />
                </PillButton>
                <MonthPicker day={day} locale={locale} onPick={onDay}>
                  <PillButton
                    variant="label"
                    className="h-auto! min-h-11 min-w-0 shrink! gap-1 rounded-full! ps-0! pe-2! lg:ps-1! lg:pe-3!"
                  >
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="whitespace-nowrap text-lg font-bold leading-[21px]">
                        {month}
                      </span>
                      {project && (
                        <span
                          className="w-0 min-w-full truncate text-[13px] leading-4 text-muted-foreground"
                          title={project}
                        >
                          {project}
                        </span>
                      )}
                    </span>
                    <FiChevronDown aria-hidden className="shrink-0 text-muted-foreground" />
                  </PillButton>
                </MonthPicker>
              </FloatingPill>
              {steps && (
                <div className="flex shrink-0">
                  <PillButton aria-label="Zurückblättern" className={button} onClick={steps.prev}>
                    <FiChevronLeft />
                  </PillButton>
                  <PillButton aria-label="Weiterblättern" className={button} onClick={steps.next}>
                    <FiChevronRight />
                  </PillButton>
                </div>
              )}
            </>
          }
          end={
            <div className="flex max-w-full flex-wrap items-center justify-end lg:gap-1">
              <PillButton
                aria-label={`Heute, ${format(today, { day: 'numeric', month: 'long' })}`}
                className={button}
                onClick={() => onDay(today)}
              >
                <span className="grid size-[25px] place-items-center rounded-[7px] border-2 border-current text-xs font-bold leading-none">
                  {Number(today.slice(8))}
                </span>
              </PillButton>
              {tabs}
              {picker}
              {more}
              {action}
            </div>
          }
        />
      </div>
    </>
  );
}

/** The round „Neu“; `ref` and the other props come from the menu that may open from it. */
export function RoundNewButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label="Neu"
      className={cn(
        'pointer-events-auto grid size-14 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-secondary-600 text-white shadow-lg hover:bg-secondary-700',
        className
      )}
      {...props}
    >
      <PiPlus aria-hidden className="size-6" />
    </button>
  );
}

/** Lies over the calendar's foot, which fades out behind it. */
export function CompactFooter({ tabs, action }: { tabs: ReactNode; action: ReactNode }) {
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-end gap-3 px-4 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]',
        tabs && 'bg-linear-to-t from-background from-60% to-transparent'
      )}
    >
      {tabs}
      {action}
    </div>
  );
}
