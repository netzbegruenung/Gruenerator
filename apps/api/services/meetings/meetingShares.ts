/**
 * Whom a meeting is shared with. Offered are the owner's projects and the people
 * in them; anyone else is refused, so an id from elsewhere cannot be added.
 */
import { type MeetingShareKind, type MeetingShares } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

import { activeProjectsSql, meetingRole } from './meetingAccess.js';

const UNNAMED = 'Ohne Namen';

export async function listShares(meetingId: string, userId: string): Promise<MeetingShares | null> {
  if ((await meetingRole(meetingId, userId)) !== 'owner') return null;
  const db = getPostgresInstance();
  const [people, projects] = await Promise.all([
    db.query<{ id: string; name: string | null; shared: boolean }>(
      `SELECT p.id, p.display_name AS name, s.id IS NOT NULL AS shared
         FROM profiles p
         LEFT JOIN meeting_shares s ON s.meeting_id = $1 AND s.user_id = p.id
        WHERE p.id <> $2
          AND (s.id IS NOT NULL OR p.id IN (
            SELECT other.user_id FROM group_memberships other
             WHERE other.is_active = TRUE AND other.group_id IN (${activeProjectsSql('$2')})))
        ORDER BY p.display_name NULLS LAST, p.id`,
      [meetingId, userId]
    ),
    db.query<{ id: string; name: string; shared: boolean }>(
      `SELECT g.id, g.name, s.id IS NOT NULL AS shared
         FROM groups g
         LEFT JOIN meeting_shares s ON s.meeting_id = $1 AND s.group_id = g.id
        WHERE g.deleted_at IS NULL
          AND (s.id IS NOT NULL
               OR (g.archived_at IS NULL AND g.id IN (${activeProjectsSql('$2')})))
        ORDER BY g.name, g.id`,
      [meetingId, userId]
    ),
  ]);
  const person = (p: (typeof people)[number]) => ({
    userId: p.id,
    displayName: p.name ?? UNNAMED,
  });
  const project = (g: (typeof projects)[number]) => ({ groupId: g.id, name: g.name });
  return {
    people: people.filter((p) => p.shared).map(person),
    projects: projects.filter((g) => g.shared).map(project),
    candidates: {
      people: people.filter((p) => !p.shared).map(person),
      projects: projects.filter((g) => !g.shared).map(project),
    },
  };
}

export async function addShare(
  meetingId: string,
  kind: MeetingShareKind,
  targetId: string,
  userId: string
): Promise<boolean> {
  const shares = await listShares(meetingId, userId);
  if (!shares) return false;
  const known =
    kind === 'person'
      ? [...shares.people, ...shares.candidates.people].some((p) => p.userId === targetId)
      : [...shares.projects, ...shares.candidates.projects].some((g) => g.groupId === targetId);
  if (!known) return false;
  await getPostgresInstance().query(
    `INSERT INTO meeting_shares (meeting_id, user_id, group_id) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [meetingId, kind === 'person' ? targetId : null, kind === 'project' ? targetId : null]
  );
  return true;
}

export async function removeShare(
  meetingId: string,
  kind: MeetingShareKind,
  targetId: string,
  userId: string
): Promise<boolean> {
  if ((await meetingRole(meetingId, userId)) !== 'owner') return false;
  await getPostgresInstance().query(
    kind === 'person'
      ? 'DELETE FROM meeting_shares WHERE meeting_id = $1 AND user_id = $2'
      : 'DELETE FROM meeting_shares WHERE meeting_id = $1 AND group_id = $2',
    [meetingId, targetId]
  );
  return true;
}
