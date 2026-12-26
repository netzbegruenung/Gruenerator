import { z } from 'zod';

/**
 * What `describePoll` in the API's `schedulePollTools.ts` returns, for the card on
 * web (`SchedulePollToolUI`) and in the app (`SchedulePollCard`).
 */
const pollResultSchema = z.object({
  titel: z.string(),
  link: z.url({ protocol: /^https?$/ }),
  termine: z
    .array(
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
    )
    .min(1),
  antworten: z.number(),
});

/** Two whole weeks. A card is a glance; the poll itself lists the rest. */
const MAX_DAYS = 14;

export interface SchedulePollCardDate {
  /** The whole date in words, for screen readers. */
  label: string;
  slot: { day: string; startTime: string | null; endTime: string | null };
  /** „2 ja, 1 zur Not“; empty before the first answer. */
  votes: string;
  isDecided: boolean;
}

/** One tile: a day with all its times. */
export interface SchedulePollCardDay {
  day: string;
  dates: SchedulePollCardDate[];
}

export interface SchedulePollCardView {
  title: string;
  link: string;
  answers: string;
  /** The day of every date, for `formatPollSpan`; also of those the card leaves out. */
  allDays: string[];
  days: SchedulePollCardDay[];
  /** „und 3 weitere Tage“; empty when every day has a tile. */
  hidden: string;
}

/** Null for a list, an error or a deletion: those are a line, not a card. */
export function parseSchedulePoll(result: unknown): SchedulePollCardView | null {
  const poll = pollResultSchema.safeParse(result);
  if (!poll.success) return null;
  const { titel, link, termine, antworten } = poll.data;
  const days = new Map<string, SchedulePollCardDate[]>();
  for (const date of termine) {
    const dates = days.get(date.tag) ?? [];
    dates.push({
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
    });
    days.set(date.tag, dates);
  }
  const hiddenDays = days.size - MAX_DAYS;
  return {
    title: titel,
    link,
    answers:
      antworten === 0
        ? 'Noch keine Antworten'
        : antworten === 1
          ? '1 Antwort'
          : `${antworten} Antworten`,
    allDays: termine.map((date) => date.tag),
    days: [...days].slice(0, MAX_DAYS).map(([day, dates]) => ({ day, dates })),
    hidden:
      hiddenDays <= 0
        ? ''
        : hiddenDays === 1
          ? 'und 1 weiterer Tag'
          : `und ${hiddenDays} weitere Tage`,
  };
}
