/**
 * Every minute: reminds of appointments that are about to begin and tells projects what
 * changed. Runs in every process; a row is claimed in one statement, so one of them sends.
 */
import { type CalendarReminder } from '@gruenerator/contracts';
import { projectCalendarPath } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../../utils/intervalWorker.js';
import { createLogger } from '../../../utils/logger.js';
import { berlinClock, berlinDay, berlinInstant, shiftDay } from '../../briefing/time.js';
import { profileMayUseMeetings } from '../../meetings/adminOnlyGate.js';
import { notifyGroupUsers } from '../../notifications/groupNotifications.js';
import { createNotification } from '../../notifications/NotificationService.js';

import { readableEventsSql } from './eventAccess.js';
import { type KnownEvent } from './eventNotices.js';
import { readForNotice } from './eventRepository.js';

const log = createLogger('CalendarNotices');

const LEAD: Record<CalendarReminder, string> = {
  '10m': `e.starts_at - interval '10 minutes'`,
  '30m': `e.starts_at - interval '30 minutes'`,
  '1h': `e.starts_at - interval '1 hour'`,
  // The same time of day, also when the clocks change in between.
  '1d': `(e.starts_at AT TIME ZONE 'Europe/Berlin' - interval '1 day') AT TIME ZONE 'Europe/Berlin'`,
};
const BEGINS = `COALESCE(e.starts_at, e.first_day::timestamp AT TIME ZONE 'Europe/Berlin')`;
const DUE = `CASE
  WHEN e.first_day IS NOT NULL THEN (e.first_day - 1 + time '18:00') AT TIME ZONE 'Europe/Berlin'
  ${Object.entries(LEAD)
    .map(([lead, at]) => `WHEN r.lead = '${lead}' THEN ${at}`)
    .join('\n  ')}
END`;

const DAY = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});

const dayText = (day: string) => DAY.format(new Date(`${day}T12:00:00Z`));
/** The Berlin day of either form of `start`. */
const dayOf = ({ allDay, start }: KnownEvent) => (allDay ? start : berlinDay(new Date(start)));

function whenText(event: KnownEvent): string {
  const day = dayText(dayOf(event));
  if (!event.allDay) return `${day}, ${berlinClock(new Date(event.start))} Uhr`;
  const last = shiftDay(event.end, -1);
  return last === event.start ? `${day}, ganztägig` : `${day} bis ${dayText(last)}`;
}

function reminderTitle(event: KnownEvent, now: Date): string {
  const today = berlinDay(now);
  const day = dayOf(event);
  const clock = event.allDay ? null : `${berlinClock(new Date(event.start))} Uhr`;
  const when =
    day === today
      ? clock
      : day === shiftDay(today, 1)
        ? ['Morgen', clock].filter(Boolean).join(', ')
        : whenText(event);
  return `${when}: ${event.title}`;
}

type Account = { is_admin: boolean | null; email: string | null };
const mayUse = ({ is_admin, email }: Account) =>
  profileMayUseMeetings({ is_admin: is_admin === true, email: email ?? undefined });

export async function sendDueReminders(now = new Date()): Promise<number> {
  const claimed = await getPostgresInstance().query<
    { event_id: string; user_id: string } & Account
  >(
    `UPDATE calendar_event_reminders r
        SET sent_for = ${BEGINS}
       FROM calendar_events e, profiles p
      WHERE e.id = r.event_id AND p.id = r.user_id AND e.deleted_at IS NULL
        AND r.sent_for IS DISTINCT FROM ${BEGINS}
        AND ${BEGINS} > $1 AND ${BEGINS} < $1::timestamptz + interval '3 days'
        AND ${DUE} <= $1 AND ${DUE} >= r.set_at
        AND ${readableEventsSql('r.user_id')}
      RETURNING r.event_id, r.user_id, p.is_admin, p.email`,
    [now]
  );
  const wanted = claimed.filter(mayUse);
  if (wanted.length === 0) return 0;
  const events = await readForNotice([...new Set(wanted.map(({ event_id }) => event_id))]);
  const sent = await Promise.allSettled(
    wanted.map(async ({ event_id, user_id }) => {
      const found = events.get(event_id);
      if (!found) return;
      await createNotification({
        userId: user_id,
        type: 'calendar_event_reminder',
        title: reminderTitle(found.event, now),
        body: found.event.location ?? 'Erinnerung an deinen Termin',
        ...(found.path && { actionUrl: found.path }),
        groupKey: `calendar-event-${event_id}`,
        // No project here: muting one must not mute what was asked for.
        metadata: { eventId: event_id },
      });
    })
  );
  const failed = sent.filter(({ status }) => status === 'rejected').length;
  log.info(`Reminded ${wanted.length - failed} time(s), ${failed} failed`);
  return wanted.length - failed;
}

const isOver = ({ allDay, end }: KnownEvent, now: Date) =>
  (allDay ? berlinInstant(end, '00:00') : new Date(end)) <= now;

/** What the members hear; null if they missed nothing. */
function newsOf(known: KnownEvent | null, current: KnownEvent | null, now: Date) {
  const isPast = [known, current].every((event) => !event || isOver(event, now));
  if (isPast) return null;
  if (!known) {
    return {
      type: 'calendar_event_created' as const,
      title: `Neuer Termin: ${current!.title}`,
      text: whenText(current!),
    };
  }
  if (!current) {
    return {
      type: 'calendar_event_changed' as const,
      title: `Termin entfällt im Projekt: ${known.title}`,
      text: whenText(known),
    };
  }
  const isMoved = known.start !== current.start || known.end !== current.end;
  if (!isMoved && known.location === current.location) return null;
  return {
    type: 'calendar_event_changed' as const,
    title: `${isMoved ? 'Termin verschoben' : 'Neuer Ort'}: ${current.title}`,
    text: isMoved
      ? `Jetzt ${whenText(current)}, bisher ${whenText(known)}`
      : (current.location ?? 'Der Termin hat keinen Ort mehr.'),
  };
}

export async function sendDueNotices(now = new Date()): Promise<void> {
  const db = getPostgresInstance();
  const due = await db.query<{
    event_id: string;
    group_id: string;
    actor_id: string;
    known: KnownEvent | null;
  }>(
    `DELETE FROM calendar_event_notices WHERE due_at <= $1
     RETURNING event_id, group_id, actor_id, known`,
    [now]
  );
  if (due.length === 0) return;
  const events = await readForNotice([...new Set(due.map(({ event_id }) => event_id))]);
  for (const { event_id, group_id, actor_id, known } of due) {
    const found = events.get(event_id);
    const current = found?.groupId === group_id ? found : null;
    const news = newsOf(known, current?.event ?? null, now);
    if (!news) continue;
    const members = await db.query<{ id: string } & Account>(
      `SELECT p.id, p.is_admin, p.email
         FROM group_memberships gm JOIN profiles p ON p.id = gm.user_id
        WHERE gm.group_id = $1 AND gm.is_active = TRUE`,
      [group_id]
    );
    await notifyGroupUsers({
      groupId: group_id,
      excludeUserId: actor_id,
      userIds: members.filter(mayUse).map(({ id }) => id),
      type: news.type,
      title: news.title,
      body: news.text,
      actionUrl: current?.path ?? projectCalendarPath(group_id),
      metadata: { eventId: event_id },
    });
  }
  log.info(`Handled ${due.length} project change(s)`);
}

const worker = createIntervalWorker({
  name: 'CalendarNotices',
  intervalMs: 60_000,
  tick: async () => {
    await sendDueReminders();
    await sendDueNotices();
  },
});

export const startCalendarNoticeWorker = () => worker.start();
