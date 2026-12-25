import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { docsAccessWhere } from '../../routes/docs/constants.js';

/** Kanban boards the person may write to: own, as editor, or through a project with writing. */
export async function listWritableBoards(userId: string): Promise<{ id: string; title: string }[]> {
  return getPostgresInstance().query<{ id: string; title: string }>(
    `SELECT cd.id, cd.title
       FROM collaborative_documents cd
      WHERE cd.document_subtype = 'boards' AND cd.is_deleted = false AND cd.deleted_at IS NULL
        AND COALESCE(cd.content, '') !~ '"board_type"\\s*:\\s*"whiteboard"'
        AND COALESCE(cd.content, '') !~ '"is_archived"\\s*:\\s*true'
        AND (cd.created_by = $1
             OR cd.permissions->($1::text)->>'level' IN ('owner', 'editor')
             OR cd.id::text IN (
               SELECT gcs.content_id
                 FROM group_content_shares gcs
                INNER JOIN group_memberships gm
                   ON gm.group_id = gcs.group_id AND gm.user_id = $1 AND gm.is_active = TRUE
                INNER JOIN groups g ON g.id = gm.group_id AND g.deleted_at IS NULL
                WHERE gcs.content_type = 'collaborative_documents'
                  AND gcs.permissions->>'write' = 'true'))
      ORDER BY cd.updated_at DESC, cd.id`,
    [userId]
  );
}

/** The newest export of this meeting to a board the person can still open. */
export async function lastExport(
  meetingId: string,
  userId: string
): Promise<{ boardId: string; boardTitle: string } | null> {
  const rows = await getPostgresInstance().query<{ boardId: string; boardTitle: string }>(
    `SELECT e.board_id AS "boardId", cd.title AS "boardTitle"
       FROM meeting_exports e
      INNER JOIN collaborative_documents cd ON cd.id = e.board_id
      WHERE e.meeting_id = $1 AND ${docsAccessWhere('$3', '$2')} AND cd.deleted_at IS NULL
      ORDER BY e.created_at DESC
      LIMIT 1`,
    [meetingId, userId, ['boards']]
  );
  return rows[0] ?? null;
}
