import { type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';

import { failure } from '../useMeetings';

/**
 * The query keys of the calendars. Every write refreshes them by prefix, so they are spelt
 * here only. A project's prefix alone means all projects.
 */
export const calendarKeys = {
  mine: ['calendar'],
  projects: ['calendar-project'],
  project: (id: string) => ['calendar-project', id],
};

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
