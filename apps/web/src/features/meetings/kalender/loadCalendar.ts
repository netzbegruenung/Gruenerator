import { type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';

import { failure } from '../useMeetings';

const berlin = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' });

/** `YYYY-MM-DD` in the time zone of the calendar. */
export const berlinDay = (date: Date): string => berlin.format(date);

/** The person's own calendar; `to` is the first day that is not part of the range. */
export async function loadCalendar(from: string, to: string): Promise<CalendarView> {
  const res = await getContractsClient().calendar.get({ query: { from, to } });
  if (res.status !== 200) throw failure(res);
  return res.body;
}

/** The calendar of a project, by its slug or uuid. */
export async function loadProjectCalendar(
  groupId: string,
  from: string,
  to: string
): Promise<CalendarView> {
  const res = await getContractsClient().calendar.project({
    params: { groupId },
    query: { from, to },
  });
  if (res.status !== 200) throw failure(res);
  return res.body;
}
