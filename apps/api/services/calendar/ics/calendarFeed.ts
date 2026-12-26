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
import { decryptCredential, encryptCredential } from '../../../utils/validation/encryption.js';
import { berlinDay, shiftDay } from '../../briefing/time.js';
import { profileMayUseMeetings } from '../../meetings/adminOnlyGate.js';
import { loadCalendarView } from '../calendarView.js';

import { deleteFeed, findFeedByHash, getFeed, isInProject, upsertFeed } from './feedRepository.js';

const DAYS_BACK = 90;
const DAYS_AHEAD = 365;

const NOT_FOUND = { status: 404 as const, error: 'Kalender nicht gefunden' };
const NO_PROJECT_YET = {
  status: 400 as const,
  error: 'Projektkalender lassen sich noch nicht ausgeben',
};
const INCOMPLETE = {
  status: 503 as const,
  error: 'Der Kalender ist gerade nicht vollständig lesbar',
};

const baseUrl = (value: string | undefined) => (value ?? '').replace(/\/$/, '');
const feedUrl = (token: string) =>
  `${baseUrl(env.BASE_URL) || 'http://localhost:3001'}/api/calendar/feed/${token}.ics`;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const groupIdOf = (calendar: string) => (calendar === 'mine' ? null : calendar);

/** Why this person cannot have this calendar handed out, or null. */
async function refusal(userId: string, groupId: string | null) {
  if (groupId === null) return null;
  if (!(await isInProject(userId, groupId))) return NOT_FOUND;
  // To come with loadProjectCalendarView.
  return NO_PROJECT_YET;
}

async function render(
  userId: string,
  sources: readonly CalendarFeedSource[],
  now: Date
): Promise<{ ics: string } | typeof INCOMPLETE> {
  const today = berlinDay(now);
  const view = await loadCalendarView({
    userId,
    from: shiftDay(today, -DAYS_BACK),
    to: shiftDay(today, DAYS_AHEAD + 1),
    external: false,
  });
  if (sources.some((source) => view.unavailable.includes(source))) return INCOMPLETE;
  const wanted = new Set<string>(sources);
  return {
    ics: calendarToIcs(
      {
        name: 'Grünerator',
        entries: view.entries.filter((entry) => wanted.has(entry.source)),
        origin: baseUrl(env.WEB_BASE_URL ?? env.BASE_URL),
      },
      now
    ),
  };
}

export async function buildCalendarFile(
  userId: string,
  calendar: string,
  sources: readonly CalendarFeedSource[] = calendarFeedSourceSchema.options,
  now = new Date()
) {
  return (await refusal(userId, groupIdOf(calendar))) ?? render(userId, sources, now);
}

export async function createFeed(
  userId: string,
  calendar: string,
  sources: CalendarFeedSource[]
): Promise<CalendarFeed | typeof NOT_FOUND | typeof NO_PROJECT_YET> {
  const groupId = groupIdOf(calendar);
  const refused = await refusal(userId, groupId);
  if (refused) return refused;
  const token = randomBytes(32).toString('base64url');
  const chosen = calendarFeedSourceSchema.options.filter((source) => sources.includes(source));
  await upsertFeed(
    { userId, groupId },
    { sources: chosen, token_hash: hashToken(token), token_encrypted: encryptCredential(token) }
  );
  return { url: feedUrl(token), sources: chosen };
}

export async function findFeed(userId: string, calendar: string): Promise<CalendarFeed | null> {
  const feed = await getFeed({ userId, groupId: groupIdOf(calendar) });
  return feed
    ? { url: feedUrl(decryptCredential(feed.token_encrypted)), sources: feed.sources }
    : null;
}

export async function removeFeed(userId: string, calendar: string): Promise<void> {
  await deleteFeed({ userId, groupId: groupIdOf(calendar) });
}

/** The feed behind a token; access is checked anew on every request. */
export async function readFeed(
  token: string,
  now = new Date()
): Promise<{ ics: string } | typeof NOT_FOUND | typeof INCOMPLETE> {
  const feed = await findFeedByHash(hashToken(token));
  if (!feed || !profileMayUseMeetings({ is_admin: feed.is_admin ?? false })) return NOT_FOUND;
  if (feed.group_id !== null) {
    // No link of a project can be created yet, so none is served either.
    return (await isInProject(feed.user_id, feed.group_id)) ? INCOMPLETE : NOT_FOUND;
  }
  return render(feed.user_id, feed.sources, now);
}
