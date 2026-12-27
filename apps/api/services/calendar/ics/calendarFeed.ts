/**
 * The own calendar handed out: as an .ics file and as a link another calendar
 * subscribes to. It holds only what lives in the Grünerator, never Google,
 * Outlook or subscribed calendars, and it is never half: a source that cannot
 * be read fails the whole answer, or the subscriber would delete its entries.
 */
import { createHash, randomBytes } from 'node:crypto';

import {
  type CalendarFeed,
  type CalendarFeedSource,
  calendarFeedSourceSchema,
} from '@gruenerator/contracts';
import { calendarToIcs } from '@gruenerator/shared/utils';

import { env } from '../../../config/env.js';
import { createLogger } from '../../../utils/logger.js';
import { decryptCredential, encryptCredential } from '../../../utils/validation/encryption.js';
import { berlinDay, shiftDay } from '../../briefing/time.js';
import { resolveGroupId } from '../../groups/resolveGroupId.js';
import { profileMayUseMeetings } from '../../meetings/adminOnlyGate.js';
import { loadCalendarView } from '../calendarView.js';
import { isActiveMember } from '../events/eventAccess.js';
import { readEventDetails } from '../events/eventRepository.js';
import { loadProjectCalendarView } from '../projectCalendarView.js';

import {
  deleteFeed,
  findFeedByHash,
  getFeed,
  getProjectName,
  upsertFeed,
} from './feedRepository.js';

const log = createLogger('calendar');

const DAYS_BACK = 90;
const DAYS_AHEAD = 365;
/** More than a page shows: a subscriber reads the whole window at once. */
export const CALENDAR_FEED_MAX_EVENTS = 5000;
// Like the feed, a download holds no recordings unless they are asked for.
const FILE_SOURCES: readonly CalendarFeedSource[] = ['poll', 'card', 'event'];

const NOT_FOUND = { status: 404 as const, error: 'Kalender nicht gefunden' };
const INCOMPLETE = {
  status: 503 as const,
  error: 'Der Kalender ist gerade nicht vollständig lesbar',
};

const baseUrl = (value: string | undefined) => (value ?? '').replace(/\/$/, '');
const feedUrl = (token: string) =>
  `${baseUrl(env.BASE_URL) || 'http://localhost:3001'}/api/calendar/feed/${token}.ics`;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** null is „Mein Kalender“, undefined a project nobody has: never to be confused. */
async function groupIdOf(calendar: string): Promise<string | null | undefined> {
  if (calendar === 'mine') return null;
  return (await resolveGroupId(calendar)) ?? undefined;
}

/** `groupId` null is „Mein Kalender“. */
async function render(
  userId: string,
  groupId: string | null,
  sources: readonly CalendarFeedSource[],
  now: Date
): Promise<{ ics: string } | typeof NOT_FOUND | typeof INCOMPLETE> {
  const today = berlinDay(now);
  const range = {
    userId,
    from: shiftDay(today, -DAYS_BACK),
    to: shiftDay(today, DAYS_AHEAD + 1),
    maxEvents: CALENDAR_FEED_MAX_EVENTS,
    sources,
  };
  const view =
    groupId === null
      ? await loadCalendarView({ ...range, external: false })
      : await loadProjectCalendarView({ ...range, groupId });
  if (!view) return NOT_FOUND;
  if (sources.some((source) => view.unavailable.includes(source))) return INCOMPLETE;
  const project = groupId === null ? null : await getProjectName(groupId);
  const wanted = new Set<string>(sources);
  const entries = view.entries.filter((entry) => wanted.has(entry.source));
  const details = await readEventDetails(
    userId,
    entries.flatMap((entry) => (entry.source === 'event' ? [entry.id] : []))
  ).catch((error: Error) => {
    log.warn('calendar file: appointment details failed', { error: error.message });
    return null;
  });
  if (!details) return INCOMPLETE;
  return {
    ics: calendarToIcs(
      {
        name: `Grünerator: ${groupId === null ? 'Mein Kalender' : (project ?? 'Projekt')}`,
        // An appointment without details was trashed or taken away just now.
        entries: entries.flatMap((entry) => {
          if (entry.source !== 'event') return [entry];
          const found = details.get(entry.id);
          return found ? [{ ...entry, ...found }] : [];
        }),
        origin: baseUrl(env.WEB_BASE_URL ?? env.BASE_URL),
      },
      now
    ),
  };
}

export async function buildCalendarFile(
  userId: string,
  calendar: string,
  sources: readonly CalendarFeedSource[] = FILE_SOURCES,
  now = new Date()
) {
  const groupId = await groupIdOf(calendar);
  return groupId === undefined ? NOT_FOUND : render(userId, groupId, sources, now);
}

export async function createFeed(
  userId: string,
  calendar: string,
  sources: CalendarFeedSource[]
): Promise<CalendarFeed | typeof NOT_FOUND> {
  const groupId = await groupIdOf(calendar);
  if (groupId === undefined) return NOT_FOUND;
  if (groupId !== null && !(await isActiveMember(userId, groupId))) return NOT_FOUND;
  const token = randomBytes(32).toString('base64url');
  const chosen = calendarFeedSourceSchema.options.filter((source) => sources.includes(source));
  await upsertFeed(
    { userId, groupId },
    { sources: chosen, token_hash: hashToken(token), token_encrypted: encryptCredential(token) }
  );
  return { url: feedUrl(token), sources: chosen };
}

export async function findFeed(userId: string, calendar: string): Promise<CalendarFeed | null> {
  const groupId = await groupIdOf(calendar);
  if (groupId === undefined) return null;
  const feed = await getFeed({ userId, groupId });
  return feed
    ? { url: feedUrl(decryptCredential(feed.token_encrypted)), sources: feed.sources }
    : null;
}

export async function removeFeed(userId: string, calendar: string): Promise<void> {
  const groupId = await groupIdOf(calendar);
  if (groupId !== undefined) await deleteFeed({ userId, groupId });
}

/** The feed behind a token; access is checked anew on every request. */
export async function readFeed(
  token: string,
  now = new Date()
): Promise<{ ics: string } | typeof NOT_FOUND | typeof INCOMPLETE> {
  const feed = await findFeedByHash(hashToken(token));
  if (!feed) return NOT_FOUND;
  const account = { is_admin: feed.is_admin ?? false, email: feed.email ?? undefined };
  if (!profileMayUseMeetings(account)) return NOT_FOUND;
  return render(feed.user_id, feed.group_id, feed.sources, now);
}
