import { slugifyName } from './slug.js';

import type { CalendarReminder, MeetingListItem } from '@gruenerator/contracts';

/** Without this tick nothing is recorded or uploaded, on web and in the app. */
export const MEETING_CONSENT =
  'Alle Anwesenden wissen von der Aufnahme und der Auswertung durch KI, auch im Chat und in verbundenen Programmen, und sind einverstanden.';

/** „Di., 22. Dez.“, with the year once it is another one. */
export function formatMeetingDay(iso: string): string {
  const at = new Date(iso);
  return at.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

/** „1 Std. 32 Min.“ */
export function formatMeetingDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${hours} Std.`, (rest > 0 || hours === 0) && `${rest} Min.`]
    .filter(Boolean)
    .join(' ');
}

export const CALENDAR_REMINDER_TEXT: Record<CalendarReminder, string> = {
  '10m': '10 Minuten vorher',
  '30m': '30 Minuten vorher',
  '1h': '1 Stunde vorher',
  '1d': '1 Tag vorher',
};

/** By the id of the recording: the upload comes before there is a meeting. */
export const evaluationPath = (recordingId: string): string =>
  `/meetings/auswertung/${recordingId}`;

/** `/meetings/<title>-<suffix>`: only the suffix is looked up, the title may change. */
export const meetingPath = ({ title, slugSuffix }: Pick<MeetingListItem, 'title' | 'slugSuffix'>) =>
  `/meetings/${slugifyName(title, 'meeting')}-${slugSuffix}`;

const CALENDAR_PAGE = '/meetings/kalender/';
/** The person's own calendar in the address; anything else there is a project. */
const MINE = 'mein';

export const projectCalendarPath = (projectRef: string): string => `${CALENDAR_PAGE}${projectRef}`;

/** Where the app opens an appointment: in the calendar of its project (slug or uuid), else in one's own. */
export const appointmentPath = (projectRef: string | null, id: string): string =>
  `${CALENDAR_PAGE}${projectRef ?? MINE}?termin=${id}`;

/** The project an appointment link leads to; null for one's own calendar and for other links. */
export function appointmentProjectRef(path: string): string | null {
  if (!path.startsWith(CALENDAR_PAGE)) return null;
  const [ref, query] = path.slice(CALENDAR_PAGE.length).split('?');
  return query === undefined || !ref || ref === MINE ? null : ref;
}
