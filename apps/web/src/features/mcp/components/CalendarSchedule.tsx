import { type CalendarProvider } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { unwrap } from '@/features/admin/connector-test/connectorTestApi';

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const calendarDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const dayMs = 24 * 60 * 60 * 1000;

function formatAllDay(start: string, end: string): string {
  const first = new Date(start);
  const last = new Date(Math.max(first.getTime(), Date.parse(end) - 1));
  return (start.includes('T') ? localDate : calendarDate).formatRange(first, last);
}

export function CalendarSchedule({ provider }: { provider: CalendarProvider }) {
  const [days, setDays] = useState(7);
  const schedule = useMutation({
    mutationFn: async (period: number) => {
      const start = new Date();
      const end = new Date(start);
      if (period === 1) end.setTime(start.getTime() + dayMs);
      else end.setDate(end.getDate() + period);
      return unwrap(
        await getContractsClient().connections.calendar({
          params: { provider },
          query: { start: start.toISOString(), end: end.toISOString() },
        })
      );
    },
  });

  useAnnouncement(schedule.error?.message ?? '', 'assertive');

  return (
    <div className="flex flex-col gap-3 text-sm sm:pl-[46px]">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          schedule.mutate(days);
        }}
      >
        <label className="flex flex-col gap-1">
          Zeitraum im Hauptkalender
          <select
            className="rounded-md border bg-background px-2 py-1.5"
            value={days}
            disabled={schedule.isPending}
            onChange={(event) => {
              setDays(Number(event.target.value));
              schedule.reset();
            }}
          >
            <option value={1}>Nächste 24 Stunden</option>
            <option value={7}>Nächste 7 Tage</option>
            <option value={14}>Nächste 14 Tage</option>
          </select>
        </label>
        <Button type="submit" variant="outline" size="sm" disabled={schedule.isPending}>
          {schedule.isPending ? 'Kalender wird geladen …' : 'Termine und freie Zeiten laden'}
        </Button>
      </form>
      {schedule.error && <p>{schedule.error.message}</p>}
      {schedule.data && (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="font-semibold">Anstehende Termine</h4>
            {schedule.data.events.length === 0 ? (
              <p>Keine Termine im gewählten Zeitraum.</p>
            ) : (
              <ul className="mt-2 space-y-2 break-words">
                {schedule.data.events.map((event) => (
                  <li key={event.id}>
                    <div>{event.title || 'Termin ohne Titel'}</div>
                    <div>
                      {event.allDay
                        ? `Ganztägig · ${formatAllDay(event.start, event.end)}`
                        : dateTime.formatRange(new Date(event.start), new Date(event.end))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="font-semibold">Freie Zeitfenster</h4>
            {schedule.data.free.length === 0 ? (
              <p>Keine freien Zeiten im gewählten Zeitraum.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {schedule.data.free.map(({ start, end }) => (
                  <li key={start}>{dateTime.formatRange(new Date(start), new Date(end))}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
