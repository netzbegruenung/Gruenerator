import { calendarRangeSchema, type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { http, HttpResponse, type HttpResponseResolver } from 'msw';

export const PROJECTS_API = 'http://localhost/api/auth/groups';
export const projectApi = (groupId: string) => `http://localhost/api/calendar/projects/${groupId}`;

/** A calendar endpoint that refuses a range the API would refuse, the own one and a project's. */
export const calendarGet = (url: string, resolver: HttpResponseResolver) =>
  http.get(url, (info) => {
    const query = Object.fromEntries(new URL(info.request.url).searchParams);
    const range = calendarRangeSchema.safeParse(query);
    if (range.success) return resolver(info);
    return HttpResponse.json({ error: range.error.issues[0]?.message }, { status: 400 });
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
): CalendarView => ({ entries, unavailable, connected: null });
