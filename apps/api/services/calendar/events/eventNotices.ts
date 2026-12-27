/**
 * What a project is told about its appointments. A change only leaves a note with what the
 * members knew before; `eventNoticeWorker.ts` compares and tells once it has been quiet for
 * a while. So dragging an appointment about gives one notice, and none if it ends up where
 * it was.
 */
import { type CalendarEntry } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('calendarEventNotices');

export type KnownEvent = Pick<CalendarEntry, 'title' | 'allDay' | 'start' | 'end'> & {
  location: string | null;
};

/** The appointment is written by now, so failing here must not fail the change. */
export async function noteProjectChange(
  actorId: string,
  eventId: string,
  before: { groupId: string; event: KnownEvent } | null,
  groupId: string | null
): Promise<void> {
  const notes = [
    ...(before ? [{ groupId: before.groupId, known: before.event }] : []),
    ...(groupId && groupId !== before?.groupId ? [{ groupId, known: null }] : []),
  ];
  try {
    for (const note of notes) {
      await getPostgresInstance().query(
        `INSERT INTO calendar_event_notices (event_id, group_id, actor_id, known, due_at)
         VALUES ($1, $2, $3, $4::jsonb, now() + interval '2 minutes')
         ON CONFLICT (event_id, group_id)
         DO UPDATE SET actor_id = EXCLUDED.actor_id, due_at = EXCLUDED.due_at`,
        [eventId, note.groupId, actorId, note.known && JSON.stringify(note.known)]
      );
    }
  } catch (error) {
    log.error(`Noting a change failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
