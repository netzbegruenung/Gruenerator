import {
  type SchedulePollAnswer,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { formatPollSlot, formatPollSpan, pollDayParts, pollTime } from '@gruenerator/shared/utils';
import { cn } from '@gruenerator/ui';
import { useEffect, useRef, useState } from 'react';
import { PiCaretLeft, PiCaretRight } from 'react-icons/pi';

import { useAuthStore } from '../../../stores/authStore';

import { DecideButton } from './DecideButton';
import { VoteButtons, VoteMark } from './VoteButtons';

const NAME_WIDTH = 180;
const OPTION_WIDTH = 150;
const nameCell =
  'sticky left-0 z-1 max-w-[180px] bg-background px-3 text-left font-normal break-words';

/** Which way the table goes on beyond its box; many systems show no scrollbar. */
function useOverflow() {
  const box = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });
  const measure = () => {
    const el = box.current;
    if (!el) return;
    // Zoomed pages scroll in fractions of a pixel.
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow((now) => (now.left === left && now.right === right ? now : { left, right }));
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  /** On by as many whole dates as fit next to the names. */
  const move = (direction: 1 | -1) => {
    const el = box.current;
    if (!el) return;
    const fitting = Math.max(1, Math.floor((el.clientWidth - NAME_WIDTH) / OPTION_WIDTH));
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: direction * fitting * OPTION_WIDTH,
      behavior: reduce ? 'auto' : 'smooth',
    });
  };
  return { box, overflow, measure, move };
}

const arrow =
  'inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-solid border-grey-200 bg-background text-foreground hover:bg-primary-50 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-background dark:border-grey-700 dark:hover:bg-primary-900';

/** Dates side by side, people below each other: my row first, the numbers at the end. */
export function PollTable({
  options,
  answers,
  votes,
  highlight,
  isOpen,
  onVote,
  onDecide,
}: {
  options: SchedulePollOption[];
  answers: SchedulePollAnswer[];
  votes: SchedulePollVotes;
  /** The best date, or the fixed one. */
  highlight: { id: string; label: string } | null;
  isOpen: boolean;
  onVote: (optionId: string, vote: SchedulePollVote | null) => void;
  /** Only for the owner, while nothing is fixed. */
  onDecide: ((option: SchedulePollOption) => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  const { box, overflow, measure, move } = useOverflow();
  const mine = answers.filter((answer) => answer.isMine);
  const others = answers.filter((answer) => !answer.isMine);
  const rows = isOpen ? others : [...mine, ...others];
  const tint = (id: string) => highlight?.id === id && 'bg-primary-50 dark:bg-primary-900';
  const line = 'border-0 border-t border-solid border-grey-200 dark:border-grey-700';

  return (
    <>
      {(overflow.left || overflow.right) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="m-0">
            {formatPollSpan(
              options.map((option) => option.day),
              locale
            )}
          </p>
          {/* aria-disabled, so the button at the end keeps the focus. */}
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Frühere Termine zeigen"
              aria-disabled={!overflow.left}
              className={arrow}
              onClick={() => move(-1)}
            >
              <PiCaretLeft aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Weitere Termine zeigen"
              aria-disabled={!overflow.right}
              className={arrow}
              onClick={() => move(1)}
            >
              <PiCaretRight aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      )}
      <div className="relative">
        {/* Keyboard users need focus on the box to scroll it (axe: scrollable-region-focusable).
            Square, because rounded corners let the dates show through left of the names. */}
        <div
          ref={box}
          onScroll={measure}
          role="region"
          aria-label="Antworten"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          className="relative overflow-x-auto overscroll-x-contain kbd:focus-visible:ring-2 kbd:focus-visible:ring-ring"
        >
          <table
            className="w-full table-fixed border-separate border-spacing-0"
            style={{ minWidth: NAME_WIDTH + options.length * OPTION_WIDTH }}
          >
            <caption className="sr-only">Wer wann kann</caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className={cn(nameCell, 'pb-4 align-bottom text-muted-foreground')}
                  style={{ width: NAME_WIDTH }}
                >
                  {answers.length === 1 ? '1 Antwort' : `${answers.length} Antworten`}
                </th>
                {options.map((option) => {
                  const parts = pollDayParts(option.day, locale);
                  const isMarked = highlight?.id === option.id;
                  return (
                    <th
                      key={option.id}
                      scope="col"
                      className={cn(
                        'rounded-t-2xl px-2 pt-3 pb-4 text-center align-bottom font-normal',
                        tint(option.id)
                      )}
                    >
                      {isMarked && (
                        <strong className="mb-2 block text-sm text-primary-700 dark:text-primary-200">
                          {highlight.label}
                        </strong>
                      )}
                      <span className="sr-only">{formatPollSlot(option, locale)}</span>
                      <span aria-hidden className="block leading-tight">
                        <span className="block text-sm">{parts.weekday}</span>
                        <span className="block text-[28px] font-bold">{parts.date}</span>
                        <span className="block text-sm">{parts.month}</span>
                        <span className="mt-1.5 block text-sm font-bold">{pollTime(option)}</span>
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {isOpen && (
                <tr>
                  <th scope="row" className={cn(nameCell, line, 'h-[68px] font-bold')}>
                    Du
                  </th>
                  {options.map((option) => (
                    <td key={option.id} className={cn('px-1 text-center', line, tint(option.id))}>
                      <div className="flex justify-center">
                        <VoteButtons
                          isCompact
                          when={formatPollSlot(option, locale)}
                          vote={votes[option.id] ?? null}
                          onVote={(vote) => onVote(option.id, vote)}
                        />
                      </div>
                    </td>
                  ))}
                </tr>
              )}
              {rows.map((answer) => (
                <tr key={answer.id}>
                  <th
                    scope="row"
                    className={cn(nameCell, line, 'h-13', answer.isMine && 'font-bold')}
                  >
                    {answer.isMine ? 'Du' : answer.name}
                    {answer.isGuest && <span className="text-muted-foreground"> (Gast)</span>}
                  </th>
                  {options.map((option) => (
                    <td key={option.id} className={cn('text-center', line, tint(option.id))}>
                      <VoteMark vote={answer.votes[option.id] ?? null} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={cn(nameCell, line)}>
                  <span className="sr-only">Zusammen</span>
                </th>
                {options.map((option) => (
                  <td
                    key={option.id}
                    className={cn(
                      'rounded-b-2xl px-2 py-4 text-center align-top leading-snug',
                      line,
                      tint(option.id)
                    )}
                  >
                    <strong className="block">
                      {option.yes} {option.yes === 1 ? 'kann' : 'können'}
                    </strong>
                    <span className="block text-sm">{option.maybe} zur Not</span>
                    {onDecide && (
                      <DecideButton
                        when={formatPollSlot(option, locale)}
                        isBest={highlight?.id === option.id}
                        className="mt-3"
                        onClick={() => onDecide(option)}
                      />
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        {overflow.right && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 z-2 w-20 bg-linear-to-l from-background to-transparent"
          />
        )}
      </div>
    </>
  );
}
