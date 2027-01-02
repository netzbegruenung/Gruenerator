'use client';

import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { formatPollSpan, pollDayParts, pollTime } from '@gruenerator/shared/utils';

import { parseSchedulePoll } from '../../lib/schedulePoll';
import { useUserProfileStore } from '../../stores/userProfileStore';
import { CopyTextButton } from '../message-parts/CopyTextButton';
import { ToolCallUI } from '../ToolCallUI';

/** The `terminumfrage_*` tools: the poll as a card; a list, an error or a deletion as a line. */
export function SchedulePollToolUI({
  toolName,
  args,
  result,
}: {
  toolName: string;
  args: Record<string, unknown>;
  result?: unknown;
}) {
  const locale = useUserProfileStore((s) => (s.locale === 'de-AT' ? 'de-AT' : 'de-DE'));
  const poll = parseSchedulePoll(result);
  if (!poll) {
    return (
      <ToolCallUI
        toolName={toolName}
        args={args ?? {}}
        state={result ? 'result' : 'call'}
        result={result}
      />
    );
  }
  return (
    <section
      aria-label={`${SCHEDULE_POLL_COPY.name} ${poll.title}`}
      className="my-2 rounded-xl border border-solid border-border bg-background p-4"
    >
      <h2 className="m-0 text-lg leading-snug font-bold break-words">{poll.title}</h2>
      <p className="m-0 text-sm">{formatPollSpan(poll.allDays, locale)}</p>
      <p className="m-0 text-sm text-foreground-muted">{poll.answers}</p>
      <ul className="m-0 my-3 grid list-none grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2 p-0">
        {poll.days.map(({ day, dates }) => {
          const parts = pollDayParts(day, locale);
          return (
            <li
              key={day}
              className="rounded-xl bg-primary-50 px-1 py-2.5 text-center text-sm leading-tight dark:bg-primary-900"
            >
              <span aria-hidden>
                <span className="block">{parts.weekday}</span>
                <span className="block text-[26px] font-bold">{parts.date}</span>
                <span className="block">{parts.month}</span>
              </span>
              {dates.map((date) => (
                <span key={date.label} className="mt-1 block">
                  <span className="sr-only">{date.label}</span>
                  <strong aria-hidden className="block">
                    {pollTime(date.slot)}
                  </strong>
                  {date.isDecided && <strong className="block">Termin steht</strong>}
                  {date.votes && <span className="block">{date.votes}</span>}
                </span>
              ))}
            </li>
          );
        })}
      </ul>
      {poll.hidden && <p className="m-0 mb-3 text-sm">{poll.hidden}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
        <a
          href={poll.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-full bg-primary-600 px-5 text-white no-underline hover:bg-primary-600/90"
        >
          Öffnen
        </a>
        <CopyTextButton
          text={poll.link}
          label="Link kopieren"
          ariaLabel="Link kopieren"
          showLabel
          className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-solid border-border bg-transparent px-5 text-foreground"
        />
      </div>
    </section>
  );
}
