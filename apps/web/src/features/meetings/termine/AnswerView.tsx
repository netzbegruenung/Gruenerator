import {
  SCHEDULE_POLL_NAME_MAX,
  type SchedulePoll,
  type SchedulePollFit,
  type SchedulePollMatch,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { formatPollDay, formatPollSlot, pollDayParts } from '@gruenerator/shared/utils';
import { announce, cn, Input } from '@gruenerator/ui';
import { memo, useId, useRef, useState } from 'react';
import { PiCheckBold, PiPlusBold, PiTildeBold } from 'react-icons/pi';

import { useMayUseTool } from '../../../config/adminToolsGate';
import { HAS_CALENDAR } from '../../../config/product';
import { useAuthStore } from '../../../stores/authStore';
import { plainButton, primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { dayTitle, groupByDay, type PollDay, timeLabel } from './pollDays';
import { completeVotes, countVotes, isSameVotes, VOTES } from './pollVotes';
import { field } from './styles';
import { type useAnswerPoll, useCalendarMatch } from './usePolls';

type Locale = 'de-DE' | 'de-AT';
type Hint = SchedulePollMatch['options'][number];
type Hints = ReadonlyMap<string, Hint>;

const FIT: Record<SchedulePollFit, string> = { free: 'frei', tight: 'knapp', busy: 'belegt' };

const TILE = {
  no: {
    Icon: PiPlusBold,
    look: 'border-secondary-500 bg-background text-foreground hover:bg-primary-50 dark:hover:bg-primary-900',
  },
  yes: {
    Icon: PiCheckBold,
    look: 'border-primary-200 bg-primary-200 text-primary-800 dark:border-primary-600 dark:bg-primary-600 dark:text-white',
  },
  maybe: {
    Icon: PiTildeBold,
    look: 'border-vote-maybe-soft bg-vote-maybe-soft text-foreground',
  },
} as const;

/** One button with three states, so its name says the state instead of `aria-pressed`. */
const Tile = memo(function Tile({
  option,
  vote,
  locale,
  hint,
  onVote,
}: {
  option: SchedulePollOption;
  vote: SchedulePollVote;
  locale: Locale;
  /** What the own calendars say about this date. */
  hint: Hint | null;
  onVote: (optionId: string, vote: SchedulePollVote) => void;
}) {
  const { Icon, look } = TILE[vote];
  const hintId = useId();
  const button = (
    <button
      type="button"
      aria-label={`${formatPollSlot(option, locale)}: ${VOTES[vote].label.toLowerCase()}`}
      {...(hint && { 'aria-describedby': hintId })}
      onClick={() => {
        const next = VOTES[vote].next;
        onVote(option.id, next);
        announce(VOTES[next].label);
      }}
      className={cn(
        'flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.5px] border-solid px-2 font-[inherit] text-lg font-bold whitespace-nowrap',
        option.endTime && 'max-sm:text-base',
        look
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      {timeLabel(option)}
    </button>
  );
  return (
    <div className="min-w-0">
      {button}
      {hint && (
        <div id={hintId} className="mt-1 px-1 text-sm break-words text-muted-foreground">
          <strong className="text-foreground">{FIT[hint.fit]}</strong>
          {hint.events.map((event) => (
            <div key={event}>{event}</div>
          ))}
        </div>
      )}
    </div>
  );
});

function Tiles({
  options,
  ...rest
}: {
  options: SchedulePollOption[];
  votes: SchedulePollVotes;
  locale: Locale;
  hints: Hints;
  onVote: (optionId: string, vote: SchedulePollVote) => void;
}) {
  const { votes, locale, hints, onVote } = rest;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(160px,100%),1fr))] gap-3">
      {options.map((option) => (
        <Tile
          key={option.id}
          option={option}
          vote={votes[option.id] ?? 'no'}
          locale={locale}
          hint={hints.get(option.id) ?? null}
          onVote={onVote}
        />
      ))}
    </div>
  );
}

/** A day with many times: its name above them, and all of them at once. */
function LongDay({
  day,
  votes,
  locale,
  hints,
  onVote,
  onVoteAll,
}: {
  day: PollDay;
  votes: SchedulePollVotes;
  locale: Locale;
  hints: Hints;
  onVote: (optionId: string, vote: SchedulePollVote) => void;
  onVoteAll: (options: SchedulePollOption[], vote: SchedulePollVote) => void;
}) {
  const { weekday, date } = dayTitle(day.day, locale);
  const isAll = day.options.every(({ id }) => votes[id] === 'yes');
  const label = isAll ? 'Keine auswählen' : 'Alle auswählen';
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <h3 className="m-0 font-body text-xl leading-snug font-normal tracking-normal text-foreground">
          {weekday}, <strong>{date}</strong>
        </h3>
        <button
          type="button"
          aria-label={`${label}, ${formatPollDay(day.day, locale)}`}
          className={`${plainButton} -mr-3 ml-auto px-3!`}
          onClick={() => onVoteAll(day.options, isAll ? 'no' : 'yes')}
        >
          {label}
        </button>
      </div>
      <div className="flex flex-col gap-4">
        {day.parts.map((part) => (
          <div key={part.label ?? ''}>
            {part.label && (
              <h4 className="m-0 mb-2 font-body text-widget font-normal tracking-normal text-muted-foreground">
                {part.label}
              </h4>
            )}
            <Tiles
              options={part.options}
              votes={votes}
              locale={locale}
              hints={hints}
              onVote={onVote}
            />
          </div>
        ))}
      </div>
    </>
  );
}

function Legend({ hasLine }: { hasLine: boolean }) {
  const circle = 'grid size-6 shrink-0 place-items-center rounded-full';
  return (
    <ul
      className={cn(
        'm-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0',
        hasLine && 'border-0 border-t border-solid border-grey-200 pt-5 dark:border-grey-700'
      )}
    >
      <li className="flex items-center gap-2">
        <span aria-hidden className={cn(circle, TILE.yes.look)}>
          <PiCheckBold className="size-3" />
        </span>
        <span>
          Einmal tippen: <strong>Ja</strong>
        </span>
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className={cn(circle, TILE.maybe.look)}>
          <PiTildeBold className="size-3" />
        </span>
        <span>
          Zweimal: <strong>zur Not</strong>
        </span>
      </li>
    </ul>
  );
}

/** When can I: one tap per date. What is not chosen is a no. */
export function AnswerView({
  poll,
  token,
  hasDetails,
  answer,
  onSaved,
  onCancel,
}: {
  poll: SchedulePoll;
  token: string;
  /** Whether something stands above that the legend needs a line against. */
  hasDetails: boolean;
  answer: ReturnType<typeof useAnswerPoll>;
  onSaved: () => void;
  /** Null for who has not come from the result. */
  onCancel: (() => void) | null;
}) {
  const id = useId();
  const locale = useAuthStore((s) => s.locale);
  const nameField = useRef<HTMLInputElement>(null);
  // Null until the person changes something, so a fresh answer from the server shows.
  const [draft, setDraft] = useState<SchedulePollVotes | null>(null);
  // The field keeps the name itself, so typing it does not render every date again.
  const [isNameChanged, setNameChanged] = useState(false);
  const [isNameMissing, setNameMissing] = useState(false);
  const [isWithdrawn, setWithdrawn] = useState(false);

  const isGuest = poll.viewer === 'guest';
  const savedVotes = poll.myAnswer?.votes ?? {};
  const savedName = (isGuest && poll.myAnswer?.name) || '';
  const votes = completeVotes(poll.options, draft ?? savedVotes);
  const canSave = !poll.myAnswer || isNameChanged || !isSameVotes(votes, savedVotes);
  const yes = countVotes(votes, 'yes');
  const maybe = countVotes(votes, 'maybe');

  const change = (next: SchedulePollVotes) => {
    setDraft((before) => ({ ...(before ?? savedVotes), ...next }));
    setWithdrawn(false);
  };
  const onVote = (optionId: string, vote: SchedulePollVote) => change({ [optionId]: vote });
  const onVoteAll = (options: SchedulePollOption[], vote: SchedulePollVote) =>
    change(Object.fromEntries(options.map((option) => [option.id, vote] as const)));

  const canSeeCalendar = useMayUseTool('terminumfragen');
  const calendar = useCalendarMatch(token, HAS_CALENDAR && !isGuest && canSeeCalendar).data;
  const hints: Hints = new Map(calendar?.options.map((option) => [option.optionId, option]));

  const days = groupByDay(poll.options);
  const isLong = days.some((day) => day.options.length > 2);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        const guestName = nameField.current?.value.trim();
        if (isGuest && !guestName) {
          setNameMissing(true);
          nameField.current?.focus();
          return;
        }
        setWithdrawn(false);
        answer.mutate({ votes, ...(isGuest && { name: guestName }) }, { onSuccess: onSaved });
      }}
    >
      {isGuest && (
        <div className="flex max-w-[480px] flex-col gap-1.5">
          <label htmlFor={`${id}name`}>Dein Name</label>
          <Input
            id={`${id}name`}
            ref={nameField}
            defaultValue={savedName}
            maxLength={SCHEDULE_POLL_NAME_MAX}
            autoComplete="name"
            aria-invalid={isNameMissing}
            aria-describedby={`${id}hint`}
            onChange={(event) => {
              setNameChanged(event.target.value.trim() !== savedName);
              setNameMissing(false);
            }}
            className={cn(field, 'h-12 scroll-my-32 text-base')}
          />
          <div id={`${id}hint`}>
            {isNameMissing && <ErrorText>Trag noch deinen Namen ein.</ErrorText>}
            <span className="text-sm text-muted-foreground">Nur für Angemeldete sichtbar.</span>
          </div>
        </div>
      )}

      <Legend hasLine={hasDetails || isGuest} />

      {calendar && (calendar.options.length > 0 || calendar.unreadable.length > 0) && (
        <p className="m-0 text-sm text-muted-foreground">
          Nur du siehst deine Termine.
          {calendar.unreadable.length > 0 &&
            ` Nicht lesbar und deshalb nicht berücksichtigt: ${calendar.unreadable.join(', ')}.`}
        </p>
      )}

      <div className={cn('flex flex-col', isLong ? 'gap-8' : 'gap-4')}>
        {days.map((day) => {
          const parts = pollDayParts(day.day, locale);
          return (
            <div key={day.day} className="[&_button]:scroll-my-28">
              {day.week && <p className="m-0 mt-2 mb-3 text-muted-foreground">{day.week}</p>}
              {isLong ? (
                <LongDay
                  day={day}
                  votes={votes}
                  locale={locale}
                  hints={hints}
                  onVote={onVote}
                  onVoteAll={onVoteAll}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <h3 className="m-0 w-[104px] shrink-0 font-body text-lg leading-snug font-normal tracking-normal text-foreground">
                    {parts.weekday}{' '}
                    <strong>
                      {parts.date}. {parts.month}
                    </strong>
                  </h3>
                  <div className="min-w-0 flex-[1_1_340px]">
                    <Tiles
                      options={day.options}
                      votes={votes}
                      locale={locale}
                      hints={hints}
                      onVote={onVote}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {poll.myAnswer && (
        <button
          type="button"
          className={`${plainButton} -ml-3 scroll-my-28 self-start px-3! underline underline-offset-4`}
          disabled={answer.isPending}
          onClick={() =>
            answer.mutate(null, {
              onSuccess: () => {
                setDraft(null);
                setNameChanged(false);
                setNameMissing(false);
                setWithdrawn(true);
                announce('Deine Antwort ist zurückgezogen.');
                if (nameField.current) nameField.current.value = '';
              },
            })
          }
        >
          Antwort zurückziehen
        </button>
      )}

      {/* As wide as the screen, so nothing shows beside it while it covers the dates. */}
      <div className="sticky bottom-0 z-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] before:absolute before:inset-y-0 before:left-1/2 before:-z-1 before:w-screen before:-translate-x-1/2 before:border-0 before:border-t before:border-solid before:border-grey-200 before:bg-background before:content-[''] dark:before:border-grey-700">
        {answer.error && <ErrorText className="pb-2">{messageOf(answer.error)}</ErrorText>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="submit" disabled={!canSave || answer.isPending} className={primaryButton}>
            {answer.isPending ? 'Wird gespeichert …' : 'Antwort speichern'}
          </button>
          {onCancel && (
            <button
              type="button"
              disabled={answer.isPending}
              className={`${plainButton} -mx-2 px-4!`}
              onClick={onCancel}
            >
              Abbrechen
            </button>
          )}
          {isWithdrawn ? (
            <span>Deine Antwort ist zurückgezogen.</span>
          ) : (
            <span className="flex items-center gap-3">
              <span className="sr-only">
                {yes} {yes === 1 ? 'passt' : 'passen'}, {maybe} zur Not
              </span>
              <span aria-hidden className="flex items-center gap-1.5 font-bold">
                <PiCheckBold className="text-primary-600 dark:text-primary-200" />
                {yes}
              </span>
              <span aria-hidden className="flex items-center gap-1.5 font-bold">
                <PiTildeBold />
                {maybe}
              </span>
            </span>
          )}
        </div>
      </div>
    </form>
  );
}
