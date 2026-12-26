import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { Badge, CalendarThumb, EntryContent, entryRowLink } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { berlinDay } from './loadCalendar';
import { SOURCES } from './sources';

const DAY_MS = 86_400_000;
const AHEAD_DAYS = 30;
const dayParts = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** „Heute“, „Morgen“ or „Mo, 28. Dez“ */
function dayLabel(day: string, today: string): string {
  if (day === today) return 'Heute';
  if (day === addDays(today, 1)) return 'Morgen';
  const parts = Object.fromEntries(
    dayParts.formatToParts(new Date(day)).map(({ type, value }) => [type, value.replace('.', '')])
  );
  return `${parts.weekday}, ${parts.day}. ${parts.month}`;
}

const startDay = ({ allDay, start }: CalendarEntry) =>
  allDay ? start : berlinDay(new Date(start));

/** The first entry that has not ended; a running one counts. */
function nextOf(entries: CalendarEntry[], today: string): CalendarEntry | undefined {
  const now = Date.now();
  const order = (entry: CalendarEntry) =>
    // All-day entries lead their day.
    `${startDay(entry)} ${entry.allDay ? '' : new Date(entry.start).toISOString()}`;
  return entries
    .filter(({ allDay, end }) => (allDay ? end > today : Date.parse(end) > now))
    .sort((a, b) => order(a).localeCompare(order(b)))[0];
}

function describe({ entries, unavailable }: CalendarView, today: string): string {
  const next = nextOf(entries, today);
  const day = next && startDay(next);
  return [
    next && day && `Nächster Termin: ${dayLabel(day < today ? today : day, today)}`,
    next?.title,
    // Something is missing, so „no appointments“ is not known.
    !next && unavailable.length === 0 && `Keine Termine in den nächsten ${AHEAD_DAYS} Tagen`,
    unavailable.length > 0 &&
      `Nicht lesbar: ${unavailable.map((source) => SOURCES[source].filterLabel).join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface CalendarRowProps {
  name: string;
  href: string;
  badge: 'Projekt' | null;
  queryKey: string;
  load: (from: string, to: string) => Promise<CalendarView>;
}

/** One calendar in the list, with what comes next in it. */
export function CalendarRow({ name, href, badge, queryKey, load }: CalendarRowProps) {
  const today = berlinDay(new Date());
  const to = addDays(today, AHEAD_DAYS + 1);
  const { data, isError } = useQuery({
    queryKey: [queryKey, today, to],
    queryFn: () => load(today, to),
    staleTime: 60_000,
    // The row says itself what went wrong.
    meta: { silent: true },
  });
  return (
    <li>
      <Link to={href} className={entryRowLink}>
        <EntryContent
          thumb={<CalendarThumb />}
          title={name}
          mark={
            badge && (
              <Badge variant="secondary" className="ml-2.5 shrink-0">
                {badge}
              </Badge>
            )
          }
        >
          {isError
            ? 'Der Kalender konnte nicht geladen werden.'
            : data
              ? describe(data, today)
              : 'Wird geladen …'}
        </EntryContent>
      </Link>
    </li>
  );
}
