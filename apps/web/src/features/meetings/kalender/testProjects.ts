import {
  calendarPageRangeSchema,
  type CalendarEntry,
  type CalendarView,
  type OwnCalendar,
} from '@gruenerator/contracts';
import { http, HttpResponse, type HttpResponseResolver } from 'msw';

import { useAuthStore } from '../../../stores/authStore';

export const PROJECTS_API = 'http://localhost/api/auth/groups';
export const projectApi = (groupId: string) => `http://localhost/api/calendar/projects/${groupId}`;

/** An instance admin may use everything, and nothing is asked about it. */
export const signInAsAdmin = () =>
  useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never });

/** Only the calendar was unlocked on „Next“. */
export const signInWithCalendarOnly = () => {
  useAuthStore.setState({ user: { id: 'u2', is_admin: false } as never });
  return http.get('http://localhost/api/early-access', () =>
    HttpResponse.json({ entries: [{ feature: 'kalender', status: 'granted' }] })
  );
};

interface QuerySchema {
  safeParse: (query: unknown) => {
    success: boolean;
    error?: { issues: { message: string }[] };
  };
}

/**
 * A calendar endpoint that refuses a query the API would refuse, the own one and a project's.
 * Without a schema of its own it takes a range.
 */
export const calendarGet = (
  url: string,
  resolver: HttpResponseResolver,
  schema: QuerySchema = calendarPageRangeSchema
) =>
  http.get(url, (info) => {
    const query = Object.fromEntries(new URL(info.request.url).searchParams);
    const parsed = schema.safeParse(query);
    if (parsed.success) return resolver(info);
    return HttpResponse.json({ error: parsed.error?.issues[0]?.message }, { status: 400 });
  });

export const project = (name: string, over: Record<string, unknown> = {}) => ({
  id: `id-${name}`,
  name,
  role: 'member',
  isAdmin: false,
  slug_suffix: 'Ab3xK9',
  ...over,
});

export const projectsAre = (...groups: ReturnType<typeof project>[]) =>
  http.get(PROJECTS_API, () => HttpResponse.json({ success: true, groups }));

export const projectView = (
  entries: CalendarEntry[] = [],
  unavailable: CalendarView['unavailable'] = []
): CalendarView => ({ entries, unavailable, connected: null, subscriptions: [] });

export const OWN_CALENDARS_API = 'http://localhost/api/calendar/calendars';
export const ownCalendarsAre = (...calendars: OwnCalendar[]) =>
  http.get(OWN_CALENDARS_API, () => HttpResponse.json({ calendars }));
