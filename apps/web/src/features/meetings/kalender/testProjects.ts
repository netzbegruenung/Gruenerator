import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { http, HttpResponse } from 'msw';

export const PROJECTS_API = 'http://localhost/api/auth/groups';
export const projectApi = (groupId: string) => `http://localhost/api/calendar/projects/${groupId}`;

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
