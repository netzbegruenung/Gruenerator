import { cn, ToggleGroup, ToggleGroupItem, widgetFrame } from '@gruenerator/ui';
import { type Dispatch, type SetStateAction, useId, useState } from 'react';

import { MonthEditor } from './MonthEditor';
import { dateOf, dayOf, DURATIONS, type Duration, type SlotRow } from './slots';
import { segment, segments } from './styles';
import { WeekEditor } from './WeekEditor';

/** Month and week are two views of the same rows, so switching loses nothing. */
export function DatesEditor({
  rows,
  answers,
  onChange,
}: {
  rows: SlotRow[];
  /** How many people answered a saved date, by `rowKey`. */
  answers: ReadonlyMap<string, number>;
  onChange: Dispatch<SetStateAction<SlotRow[]>>;
}) {
  const id = useId();
  const [view, setView] = useState<'month' | 'week'>('month');
  const [duration, setDuration] = useState<Duration>(120);
  const [shown, setShown] = useState(() => (rows[0] ? dateOf(rows[0].day) : new Date()));

  const showWeek = () => {
    // The week with the first date of the month on screen, not just the month's first week.
    const month = dayOf(shown).slice(0, 7);
    const isInMonth = (row: SlotRow) => row.day.startsWith(month);
    if (!rows.some((row) => row.day === dayOf(shown))) {
      const first = rows.find(isInMonth);
      if (first) setShown(dateOf(first.day));
      else if (dayOf(shown) < dayOf(new Date())) setShown(new Date());
    }
    setView('week');
  };

  return (
    <section aria-label="Termine" className={cn('overflow-clip', widgetFrame)}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-0 border-b border-solid border-grey-100 px-4 py-4 lg:px-6 dark:border-grey-800">
        <div className="flex flex-wrap items-center gap-2">
          <span id={id} className="mr-2 max-[699px]:w-full">
            Neue Termine dauern
          </span>
          <ToggleGroup
            type="single"
            spacing={2}
            aria-labelledby={id}
            value={String(duration)}
            onValueChange={(value) => {
              const picked = DURATIONS.find(({ minutes }) => String(minutes) === value);
              if (picked) setDuration(picked.minutes);
            }}
            className="flex-wrap"
          >
            {DURATIONS.map(({ minutes, label }) => (
              <ToggleGroupItem
                key={minutes}
                value={String(minutes)}
                className="h-11 rounded-full border border-solid border-grey-200 px-3.5 text-widget font-normal text-foreground hover:bg-background-alt hover:text-foreground data-[state=on]:border-primary-600 data-[state=on]:bg-primary-50 data-[state=on]:text-primary-700 data-[state=on]:inset-ring-0 lg:px-4.5 dark:border-grey-700 dark:data-[state=on]:border-primary-300 dark:data-[state=on]:bg-primary-900 dark:data-[state=on]:text-primary-100"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <ToggleGroup
          type="single"
          spacing={1}
          aria-label="Ansicht"
          value={view}
          onValueChange={(value) => {
            if (value === 'week') showWeek();
            else if (value === 'month') setView('month');
          }}
          className={`${segments} max-[699px]:w-full`}
        >
          <ToggleGroupItem value="month" className={segment}>
            Monat
          </ToggleGroupItem>
          <ToggleGroupItem value="week" className={segment}>
            Woche
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {view === 'month' ? (
        <MonthEditor
          rows={rows}
          duration={duration}
          shown={shown}
          answers={answers}
          onShow={setShown}
          onChange={onChange}
        />
      ) : (
        <WeekEditor
          rows={rows}
          duration={duration}
          shown={shown}
          onShow={setShown}
          onChange={onChange}
        />
      )}
    </section>
  );
}
