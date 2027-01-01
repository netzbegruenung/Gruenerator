/**
 * The one answer to who may see a meeting. Owner: whoever recorded it. Reader:
 * named in `meeting_shares`, or an active member of a project named there. The
 * system project holds every profile and therefore never counts.
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isRowId } from '../trash/ownedRowTrash.js';

export type MeetingRole = 'owner' | 'reader';

/** Projects person `$n` is really in. */
export const activeProjectsSql = (userParam: string) => `
  SELECT gm.group_id
    FROM group_memberships gm
   INNER JOIN groups g ON g.id = gm.group_id AND g.deleted_at IS NULL AND g.is_system = FALSE
   WHERE gm.user_id = ${userParam} AND gm.is_active = TRUE`;

/** Whether meeting `m` is shared with person `$n`. */
export const sharedWithSql = (userParam: string) => `EXISTS (
  SELECT 1 FROM meeting_shares s
   WHERE s.meeting_id = m.id
     AND (s.user_id = ${userParam} OR s.group_id IN (${activeProjectsSql(userParam)})))`;

export async function meetingRole(meetingId: string, userId: string): Promise<MeetingRole | null> {
  if (!isRowId(meetingId)) return null;
  const rows = await getPostgresInstance().query<{ is_owner: boolean }>(
    `SELECT m.user_id = $2 AS is_owner
       FROM meetings m
      WHERE m.id = $1 AND m.deleted_at IS NULL AND (m.user_id = $2 OR ${sharedWithSql('$2')})`,
    [meetingId, userId]
  );
  if (!rows[0]) return null;
  return rows[0].is_owner ? 'owner' : 'reader';
}
