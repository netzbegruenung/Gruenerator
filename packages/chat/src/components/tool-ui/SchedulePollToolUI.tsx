'use client';

import { z } from 'zod';

import { CopyTextButton } from '../message-parts/CopyTextButton';
import { ToolCallUI } from '../ToolCallUI';

/** What `describePoll` in the API's `schedulePollTools.ts` returns. */
const pollResultSchema = z.object({
  titel: z.string(),
  link: z.url({ protocol: /^https?$/ }),
  termine: z.array(
    z.object({
      termin: z.string(),
      ja: z.number(),
      zur_not: z.number(),
      nein: z.number(),
      festgelegt: z.boolean().optional(),
    })
  ),
});

type PollDate = z.infer<typeof pollResultSchema>['termine'][number];

const count = ({ ja, zur_not, nein }: PollDate): string =>
  [ja > 0 && `${ja} ja`, zur_not > 0 && `${zur_not} zur Not`, nein > 0 && `${nein} nein`]
    .filter(Boolean)
    .join(', ') || 'Noch keine Antworten';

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
  const poll = pollResultSchema.safeParse(result);
  if (!poll.success) {
    return (
      <ToolCallUI
        toolName={toolName}
        args={args ?? {}}
        state={result ? 'result' : 'call'}
        result={result}
      />
    );
  }
  const { titel, link, termine } = poll.data;
  return (
    <section
      aria-label={`Terminumfrage ${titel}`}
      className="my-2 rounded-lg border border-solid border-border bg-background p-4"
    >
      <strong>{titel}</strong>
      <ul className="m-0 my-2 list-none p-0 text-sm">
        {termine.map((date) => (
          <li key={date.termin} className="flex flex-wrap justify-between gap-x-4 py-1">
            <span>
              {date.termin}
              {date.festgelegt && <strong> · Termin steht</strong>}
            </span>
            <span className="text-foreground-muted">{count(date)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <a href={link} target="_blank" rel="noopener noreferrer" className="py-2 text-primary">
          Öffnen
        </a>
        <CopyTextButton
          text={link}
          ariaLabel="Link zur Terminumfrage kopieren"
          showLabel
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent py-2 text-foreground"
        />
      </div>
    </section>
  );
}
