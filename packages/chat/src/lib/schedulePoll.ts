import { z } from 'zod';

/**
 * What `describePoll` in the API's `schedulePollTools.ts` returns, for the card on
 * web (`SchedulePollToolUI`) and in the app (`SchedulePollCard`).
 */
const pollResultSchema = z.object({
  titel: z.string(),
  link: z.url({ protocol: /^https?$/ }),
  termine: z.array(
    z.object({
      termin: z.string(),
      tag: z.iso.date(),
      von: z.string().optional(),
      bis: z.string().optional(),
      ja: z.number(),
      zur_not: z.number(),
      nein: z.number(),
      festgelegt: z.boolean().optional(),
    })
  ),
  antworten: z.number(),
});

/** A card is a glance; the poll itself lists the rest. */
const MAX_TILES = 8;

export interface SchedulePollCardDate {
  /** The whole date in words, for screen readers. */
  label: string;
  slot: { day: string; startTime: string | null; endTime: string | null };
  /** „2 ja, 1 zur Not“; empty before the first answer. */
  votes: string;
  isDecided: boolean;
}

export interface SchedulePollCardView {
  title: string;
  link: string;
  answers: string;
  dates: SchedulePollCardDate[];
  hiddenCount: number;
}

/** Null for a list, an error or a deletion: those are a line, not a card. */
export function parseSchedulePoll(result: unknown): SchedulePollCardView | null {
  const poll = pollResultSchema.safeParse(result);
  if (!poll.success) return null;
  const { titel, link, termine, antworten } = poll.data;
  return {
    title: titel,
    link,
    answers:
      antworten === 0
        ? 'Noch keine Antworten'
        : antworten === 1
          ? '1 Antwort'
          : `${antworten} Antworten`,
    dates: termine.slice(0, MAX_TILES).map((date) => ({
      label: date.termin,
      slot: { day: date.tag, startTime: date.von ?? null, endTime: date.bis ?? null },
      votes: [
        date.ja > 0 && `${date.ja} ja`,
        date.zur_not > 0 && `${date.zur_not} zur Not`,
        date.nein > 0 && `${date.nein} nein`,
      ]
        .filter(Boolean)
        .join(', '),
      isDecided: date.festgelegt === true,
    })),
    hiddenCount: Math.max(0, termine.length - MAX_TILES),
  };
}
