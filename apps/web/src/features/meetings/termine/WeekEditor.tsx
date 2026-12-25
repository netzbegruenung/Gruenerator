import { formatPollDay, pollDayParts } from '@gruenerator/shared/utils';
import { Button, cn } from '@gruenerator/ui';
import { type KeyboardEvent, memo, type MouseEvent, useRef, useState } from 'react';
import { PiCaretLeft, PiCaretRight, PiX } from 'react-icons/pi';

import { useAuthStore } from '../../../stores/authStore';

import {
  addDays,
  addRow,
  dayOf,
  type Duration,
  mondayOf,
  type SlotRow,
  spanOf,
  timeOf,
} from './slots';

const STEP = 30;
const STEP_PX = 24;
const [FIRST_HOUR, LAST_HOUR] = [8, 22];
/** Grid lines above the times: the days and „Ganztägig“. */
const HEAD_ROWS = 2;

const MOVES: Record<string, [row: number, column: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  Home: [0, -7],
  End: [0, 7],
};
const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/** Clicks and focus are handled by the grid, so moving through it renders two cells, not all. */
const WeekCell = memo(function WeekCell({
  row,
  column,
  label,
  isTabStop,
  isTaken,
  isPast,
  isFullHour,
}: {
  /** 0 is „Ganztägig“. */
  row: number;
  column: number;
  label: string;
  isTabStop: boolean;
  isTaken: boolean;
  isPast: boolean;
  isFullHour: boolean;
}) {
  return (
    <button
      type="button"
      role="gridcell"
      data-cell={`${row}-${column}`}
      tabIndex={isTabStop ? 0 : -1}
      aria-label={label}
      aria-selected={isTaken}
      aria-disabled={isPast && !isTaken}
      style={{ gridColumn: column + 2, gridRow: row + HEAD_ROWS }}
      className={cn(
        'relative m-0 cursor-pointer rounded-none border-0 border-l border-solid border-grey-200 bg-transparent p-0 dark:border-grey-700',
        'focus-visible:z-2 focus-visible:outline-2 focus-visible:-outline-offset-2',
        isTaken
          ? 'focus-visible:outline-white'
          : 'focus-visible:outline-primary-600 dark:focus-visible:outline-primary-300',
        !isTaken && !isPast && 'hover:bg-primary-100 dark:hover:bg-primary-900',
        isPast && 'cursor-default bg-grey-50 dark:bg-grey-800',
        row === 0 && 'border-y',
        row > 1 && isFullHour && 'border-t border-t-grey-100 dark:border-t-grey-800'
      )}
    >
      {row === 0 && isTaken && (
        <span className="mx-1 flex h-[34px] items-center justify-center rounded-lg bg-primary-600 text-sm font-bold text-white">
          Ganztägig
        </span>
      )}
    </button>
  );
});

/**
 * The week as an ARIA grid: one tab stop, arrow keys inside. Every half hour is a
 * cell. The green blocks are only painted on top; the cells below them carry the
 * label and the click, so a date is removed the same way with mouse and keyboard.
 */
export function WeekEditor({
  rows,
  duration,
  shown,
  onShow,
  onChange,
}: {
  rows: SlotRow[];
  duration: Duration;
  /** A day of the week on screen. */
  shown: Date;
  onShow: (date: Date) => void;
  onChange: (rows: SlotRow[]) => void;
}) {
  const locale = useAuthStore((s) => s.locale);
  const grid = useRef<HTMLDivElement>(null);
  const monday = mondayOf(shown);
  const today = dayOf(new Date());
  const days = Array.from({ length: 7 }, (_, i) => dayOf(addDays(monday, i)));
  const dayNames = days.map((day) => formatPollDay(day, locale));
  const visible = rows.filter((row) => days.includes(row.day));
  const spans = visible.flatMap((row) => spanOf(row) ?? []);
  // Dates outside the usual hours stretch the week to full hours.
  const from = Math.min(FIRST_HOUR, ...spans.map((s) => Math.floor(s.from / 60))) * 60;
  const to = Math.max(LAST_HOUR, ...spans.map((s) => Math.ceil(s.to / 60))) * 60;
  const steps = (to - from) / STEP;

  // Row 0 is „Ganztägig“. It starts where evening meetings do.
  const [cell, setCell] = useState({ at: 18 * 60, column: Math.max(0, days.indexOf(today)) });
  const activeRow = cell.at < 0 ? 0 : clamp((cell.at - from) / STEP, steps - 1) + 1;

  const handleKey = (event: KeyboardEvent) => {
    const move = MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    const row = clamp(activeRow + move[0], steps);
    const column = clamp(cell.column + move[1], 6);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${row}-${column}"]`)?.focus();
  };

  const cellOf = (target: EventTarget) => {
    const id = (target as Element).closest<HTMLElement>('[data-cell]')?.dataset.cell;
    if (!id) return null;
    const [row, column] = id.split('-').map(Number);
    return { row, column, at: row === 0 ? -1 : from + (row - 1) * STEP };
  };
  const dateAt = (row: number, column: number) => {
    const at = from + (row - 1) * STEP;
    return visible.find((r) => {
      if (r.day !== days[column]) return false;
      const span = spanOf(r);
      return row === 0 ? !span : span !== null && span.from < at + STEP && span.to > at;
    });
  };
  const handleClick = (event: MouseEvent) => {
    const hit = cellOf(event.target);
    if (!hit) return;
    const day = days[hit.column];
    const date = dateAt(hit.row, hit.column);
    if (date) onChange(rows.filter((r) => r.key !== date.key));
    else if (day >= today) onChange(addRow(rows, day, hit.at, hit.row === 0 ? 0 : duration));
  };

  const sunday = addDays(monday, 6);
  const range = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatRange(monday, sunday);
  const hourLabel =
    'sticky left-0 z-3 bg-background pr-2 text-sm leading-none text-muted-foreground';

  return (
    <div className="py-4 pl-3 min-[700px]:px-4 lg:p-6">
      <div className="mb-3 -ml-3 flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 rounded-full"
          aria-label="Vorige Woche"
          onClick={() => onShow(addDays(monday, -7))}
        >
          <PiCaretLeft aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 rounded-full"
          aria-label="Nächste Woche"
          onClick={() => onShow(addDays(monday, 7))}
        >
          <PiCaretRight aria-hidden />
        </Button>
        <span aria-live="polite" className="ml-2 text-widget-title">
          {range}
        </span>
        <span className="ml-auto text-widget text-muted-foreground max-lg:hidden">
          Klick auf eine freie Zeit schlägt sie vor
        </span>
      </div>
      <div className="relative overflow-x-auto overscroll-x-contain scroll-pl-[76px]">
        <div
          ref={grid}
          role="grid"
          tabIndex={-1}
          aria-label="Woche"
          onKeyDown={handleKey}
          onClick={handleClick}
          onFocus={(event) => {
            const hit = cellOf(event.target);
            if (hit) setCell({ at: hit.at, column: hit.column });
          }}
          className="grid min-w-[720px] grid-cols-[56px_repeat(7,minmax(0,1fr))] min-[700px]:min-w-[660px] lg:min-w-[760px] lg:grid-cols-[76px_repeat(7,minmax(0,1fr))]"
          style={{ gridTemplateRows: `64px 44px repeat(${steps}, ${STEP_PX}px)` }}
        >
          <div role="row" className="contents">
            <span role="columnheader" className={hourLabel} style={{ gridColumn: 1, gridRow: 1 }}>
              <span className="sr-only">Uhrzeit</span>
            </span>
            {days.map((day, column) => {
              const parts = pollDayParts(day, locale);
              return (
                <div
                  key={day}
                  role="columnheader"
                  aria-label={dayNames[column]}
                  style={{ gridColumn: column + 2, gridRow: 1 }}
                  className="border-0 border-l border-solid border-grey-200 pt-1 text-center leading-tight dark:border-grey-700"
                >
                  <span className="block text-sm text-muted-foreground">{parts.weekday}</span>
                  <span className="block text-xl">{parts.date}</span>
                </div>
              );
            })}
          </div>
          {Array.from({ length: steps + 1 }, (_, row) => {
            const at = from + (row - 1) * STEP;
            return (
              <div key={row} role="row" className="contents">
                <span
                  role="rowheader"
                  className={cn(hourLabel, row === 0 && 'flex items-center')}
                  style={{ gridColumn: 1, gridRow: row + HEAD_ROWS }}
                >
                  {row === 0 ? (
                    'Ganz\u00ADtägig'
                  ) : (
                    <span className={cn(at % 60 !== 0 && 'sr-only')}>{timeOf(at)}</span>
                  )}
                </span>
                {days.map((day, column) => (
                  <WeekCell
                    key={column}
                    row={row}
                    column={column}
                    label={`${dayNames[column]}, ${row === 0 ? 'ganztägig' : `${timeOf(at)} Uhr`}`}
                    isTabStop={row === activeRow && column === cell.column}
                    isTaken={dateAt(row, column) !== undefined}
                    isPast={day < today}
                    isFullHour={at % 60 === 0}
                  />
                ))}
              </div>
            );
          })}
          {days.map((day, column) => (
            <div
              key={day}
              aria-hidden
              style={{ gridColumn: column + 2, gridRow: `${HEAD_ROWS + 1} / -1` }}
              className="pointer-events-none relative z-1"
            >
              {visible.map((row) => {
                const span = row.day === day ? spanOf(row) : null;
                if (!span) return null;
                return (
                  <span
                    key={row.key}
                    style={{
                      top: ((span.from - from) / STEP) * STEP_PX,
                      height: Math.max(20, ((span.to - span.from) / STEP) * STEP_PX - 2),
                    }}
                    className="absolute inset-x-1 flex items-start justify-between overflow-hidden rounded-lg bg-primary-600 px-2 py-0.5 text-sm leading-tight font-bold text-white"
                  >
                    {row.endTime ? `${row.startTime}–${row.endTime}` : `ab ${row.startTime}`}
                    <PiX className="mt-0.5 shrink-0 max-lg:hidden" />
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
