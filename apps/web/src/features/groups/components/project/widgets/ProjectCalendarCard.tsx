import { CALENDAR_MAX_DAYS, type CalendarEntry } from '@gruenerator/contracts';
import {
  addDays,
  agendaDays,
  berlinDay,
  entryTimeLabel,
  upcomingEntries,
} from '@gruenerator/shared/utils';
import {
  Button,
  WidgetCard,
  widgetListFrame,
  WidgetListRow,
  WidgetNote,
  WidgetPlacementContext,
  WidgetRow,
} from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { PiCalendarBlank } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { useAuthStore } from '../../../../../stores/authStore';
import { quietButton } from '../../../../meetings/components/buttons';
import { dayLabel } from '../../../../meetings/kalender/dates';
import { calendarKeys, loadProjectCalendar } from '../../../../meetings/kalender/loadCalendar';
import { SOURCES } from '../../../../meetings/kalender/sources';

/** So viele Termine zeigt die Karte bzw. die Liste auf dem Handy; der Rest steht im Kalender. */
const SHOWN = 5;
const SHOWN_IN_LIST = 3;

/** „Kalender“: die nächsten Termine, die dem Projekt gehören. Der Titel öffnet den Kalender. */
export function ProjectCalendarCard({ groupId, onOpen }: { groupId: string; onOpen: () => void }) {
  const placement = useContext(WidgetPlacementContext);
  const today = berlinDay(new Date());
  // `to` is the first day that is not part of the range.
  const to = addDays(today, CALENDAR_MAX_DAYS);
  const { data, isError, refetch } = useQuery({
    queryKey: [...calendarKeys.project(groupId), today, to],
    queryFn: () => loadProjectCalendar(groupId, today, to),
    staleTime: 60_000,
    // The card says itself what went wrong.
    meta: { silent: true },
  });
  const shown = placement === 'list' ? SHOWN_IN_LIST : SHOWN;

  const content = isError ? (
    <div role="alert" className="flex flex-col items-start gap-sm">
      <WidgetNote>Der Kalender konnte nicht geladen werden.</WidgetNote>
      <Button variant="brand-outline" className={quietButton} onClick={() => void refetch()}>
        Nochmal versuchen
      </Button>
    </div>
  ) : !data ? (
    <WidgetNote>Wird geladen …</WidgetNote>
  ) : (
    <>
      {data.unavailable.map((source) => (
        <WidgetNote key={source}>{SOURCES[source].unavailable}</WidgetNote>
      ))}
      <Appointments
        entries={upcomingEntries(data.entries, new Date())}
        today={today}
        shown={shown}
        // Something is missing, so „no appointments“ is not known.
        isComplete={data.unavailable.length === 0}
      />
    </>
  );

  if (placement === 'list') {
    return (
      <section aria-label="Kalender" className={widgetListFrame}>
        <WidgetListRow icon={PiCalendarBlank} title="Kalender" onClick={onOpen} />
        <div className="px-5 pb-3">{content}</div>
      </section>
    );
  }
  return (
    <WidgetCard icon={PiCalendarBlank} title="Kalender" onTitle={onOpen}>
      {content}
    </WidgetCard>
  );
}

function Appointments({
  entries,
  today,
  shown,
  isComplete,
}: {
  entries: CalendarEntry[];
  today: string;
  shown: number;
  isComplete: boolean;
}) {
  const locale = useAuthStore((state) => state.locale);
  const next = agendaDays(entries, today)
    .flatMap(({ day, entries: ofDay }) => ofDay.map((entry) => ({ day, entry })))
    .slice(0, shown);
  if (next.length === 0) {
    return isComplete ? <WidgetNote>Keine Termine in den nächsten sechs Wochen.</WidgetNote> : null;
  }
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {next.map(({ day, entry }) => {
        const { Icon, name } = SOURCES[entry.source];
        const row = (
          <>
            <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm text-muted-foreground">
                {dayLabel(day, today, locale)} · {entryTimeLabel(entry)}
              </span>
              <span className="truncate">
                <span className="sr-only">{name}: </span>
                {entry.title}
              </span>
            </span>
          </>
        );
        return (
          <li key={entry.id}>
            {entry.path ? (
              <WidgetRow asChild size="lg">
                <Link to={entry.path}>{row}</Link>
              </WidgetRow>
            ) : (
              <div className="-mx-2 flex min-h-14 items-center gap-3 px-2 py-2 text-widget text-foreground">
                {row}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
