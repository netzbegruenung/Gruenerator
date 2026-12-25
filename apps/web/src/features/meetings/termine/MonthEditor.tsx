import { formatPollDay, pollDayParts } from '@gruenerator/shared/utils';
import { Button, Calendar, cn, Input } from '@gruenerator/ui';
import { type Dispatch, memo, type SetStateAction } from 'react';
import { PiPlus, PiX } from 'react-icons/pi';

import { useAuthStore } from '../../../stores/authStore';
import { ErrorText } from '../components/ErrorText';

import {
  copyTimes,
  dateOf,
  dayOf,
  dayToCopy,
  type Duration,
  nextTime,
  rowKey,
  rowProblem,
  type SlotRow,
  sortRows,
  toggleDay,
  withStart,
} from './slots';
import { field, textButton } from './styles';

const timeField = cn(
  field,
  'w-28 min-w-0 shrink px-3 max-[699px]:px-2 max-[699px]:[&::-webkit-calendar-picker-indicator]:hidden'
);

const PollCalendar = memo(function PollCalendar({
  days,
  duration,
  shown,
  onShow,
  onChange,
}: {
  /** The chosen days as one text, so a changed time leaves the calendar alone. */
  days: string;
  duration: Duration;
  shown: Date;
  onShow: (date: Date) => void;
  onChange: Dispatch<SetStateAction<SlotRow[]>>;
}) {
  return (
    <Calendar
      mode="multiple"
      selected={days ? days.split(',').map(dateOf) : []}
      month={shown}
      onMonthChange={onShow}
      disabled={{ before: new Date() }}
      onSelect={(_selected, date) => {
        onChange((rows) => toggleDay(rows, dayOf(date), duration));
        onShow(date);
      }}
      // Square cells: the default gap between weeks makes the grid taller than wide.
      classNames={{
        root: 'w-full',
        week: 'flex w-full',
        caption_label: 'text-widget-title select-none',
        weekday: 'flex-1 text-sm font-normal text-muted-foreground select-none',
      }}
      className="bg-transparent p-0 lg:[&_td]:p-0.5 [&_button]:text-widget [&_button]:text-foreground [--cell-size:--spacing(9)] min-[360px]:[--cell-size:--spacing(10)] lg:[--cell-size:--spacing(11)]"
    />
  );
});

export function MonthEditor({
  rows,
  duration,
  shown,
  answers,
  onShow,
  onChange,
}: {
  rows: SlotRow[];
  duration: Duration;
  /** A day of the month on screen. */
  shown: Date;
  answers: ReadonlyMap<string, number>;
  onShow: (date: Date) => void;
  onChange: Dispatch<SetStateAction<SlotRow[]>>;
}) {
  const locale = useAuthStore((s) => s.locale);
  const days = [...new Set(rows.map((row) => row.day))].sort();
  const source = dayToCopy(rows);
  const replace = (next: SlotRow) =>
    onChange(rows.map((row) => (row.key === next.key ? next : row)));

  return (
    <div className="grid min-[700px]:grid-cols-[316px_minmax(0,1fr)] lg:grid-cols-[400px_minmax(0,1fr)]">
      <div className="border-0 border-solid border-grey-100 px-3 py-4 max-[699px]:border-b min-[700px]:border-r min-[700px]:px-4 lg:p-6 dark:border-grey-800">
        <PollCalendar
          days={days.join()}
          duration={duration}
          shown={shown}
          onShow={onShow}
          onChange={onChange}
        />
      </div>
      <div className="min-w-0 px-4 py-1 lg:px-6 lg:py-3">
        {rows.length === 0 ? (
          <p className="mx-0 my-3 flex min-h-12 items-center text-widget text-muted-foreground">
            Wähle im Kalender die Tage aus, die infrage kommen.
          </p>
        ) : (
          <ul className="m-0 list-none p-0">
            {days.map((day) => {
              const name = formatPollDay(day, locale);
              const parts = pollDayParts(day, locale);
              const own = rows.filter((row) => row.day === day);
              const next = nextTime(rows, day);
              return (
                <li
                  key={day}
                  className="flex gap-3.5 border-0 border-t border-solid border-grey-100 py-4 first:border-t-0 lg:gap-5 dark:border-grey-800"
                >
                  <div className="w-11 shrink-0 text-center leading-tight lg:w-14">
                    <span className="sr-only">{name}</span>
                    <span aria-hidden>
                      <span className="block text-sm text-muted-foreground">{parts.weekday}</span>
                      <span className="block text-xl">{parts.date}</span>
                      <span className="block text-sm text-muted-foreground">{parts.month}</span>
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    {own.map((row, index) => {
                      const problem = rowProblem(row);
                      const isDouble = own.slice(0, index).some((o) => rowKey(o) === rowKey(row));
                      const count = answers.get(rowKey(row)) ?? 0;
                      return (
                        <div key={row.key}>
                          <div className="flex min-h-11 items-center gap-2 max-[699px]:gap-1.5">
                            {row.startTime ? (
                              <>
                                <Input
                                  type="time"
                                  aria-label={`Beginn am ${name}`}
                                  value={row.startTime}
                                  onChange={({ target }) =>
                                    target.value && replace(withStart(row, target.value))
                                  }
                                  className={timeField}
                                />
                                <span aria-hidden>–</span>
                                <Input
                                  type="time"
                                  aria-label={`Ende am ${name}`}
                                  aria-invalid={problem !== null}
                                  value={row.endTime}
                                  onChange={({ target }) =>
                                    replace({ ...row, endTime: target.value })
                                  }
                                  className={timeField}
                                />
                              </>
                            ) : (
                              <span>Ganztägig</span>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="-mr-2 ml-auto size-11 shrink-0 rounded-full text-muted-foreground"
                              aria-label={`${name}, ${row.startTime || 'ganztägig'} entfernen`}
                              onClick={() => onChange(rows.filter(({ key }) => key !== row.key))}
                            >
                              <PiX aria-hidden />
                            </Button>
                          </div>
                          {problem && <ErrorText className="mt-1 text-sm">{problem}</ErrorText>}
                          {isDouble && (
                            <p className="m-0 mt-1 text-sm text-muted-foreground">
                              Doppelt, zählt nur einmal.
                            </p>
                          )}
                          {count > 0 && (
                            <p className="m-0 mt-1 text-sm text-muted-foreground">
                              {count === 1 ? '1 Antwort' : `${count} Antworten`}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {own.some((row) => row.startTime) && (
                      <div className="-ml-3 flex flex-wrap">
                        <button
                          type="button"
                          className={textButton}
                          aria-label={`Weitere Uhrzeit am ${name}`}
                          disabled={!next}
                          onClick={() => next && onChange(sortRows([...rows, next]))}
                        >
                          <PiPlus aria-hidden /> Weitere Uhrzeit
                        </button>
                        {day === source && (
                          <button
                            type="button"
                            className={textButton}
                            onClick={() => onChange(copyTimes(rows, day))}
                          >
                            Für alle Tage übernehmen
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
