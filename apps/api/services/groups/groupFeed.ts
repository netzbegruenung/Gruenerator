/**
 * Gruppen-Feed: eine Zeile in `group_content_shares` ist ein Beitrag. Hier
 * leben Anheften, Notiz ändern und die Kommentare je Beitrag — Kommentare
 * oberster Ebene mit ihren Antworten (eine Ebene tief).
 *
 * Rechte:
 * - Anheften/Lösen: Admins (Rolle `admin` oder Ersteller*in; in der
 *   System-Gruppe nur Instanz-Admins). Mehr als
 *   `GROUP_PIN_LIMIT` Anheftungen verdrängen die älteste.
 * - Notiz ändern: wer geteilt hat, oder Admins.
 * - Kommentieren: alle Mitglieder (der Projekttyp spielt keine Rolle).
 * - Kommentar löschen: wer ihn geschrieben hat, oder Admins. Antworten darauf
 *   bleiben stehen (`parent_id ON DELETE SET NULL`).
 *
 * Nichtmitglieder bekommen einen Wurf mit der Meldung von
 * `getPostgresAndCheckMembership`; der Handler macht daraus ein 403.
 */
import {
  GROUP_PIN_LIMIT,
  type GroupShareComment,
  type ReactionSummary,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { getReactionSummaries } from '../entityReactions/EntityReactionsService.js';

import { notifyGroupActivity } from './groupActivityNotifications.js';
import { ARCHIVED_PROJECT_READ_ONLY, AUSTAUSCH_OFF_MESSAGE } from './groupMembership.js';

import type { PostgresService } from '../../database/services/PostgresService.js';

export interface GroupFeedDeps {
  postgres: Pick<PostgresService, 'query' | 'queryOne' | 'exec'>;
  notify: typeof notifyGroupActivity;
  isInstanceAdmin: (userId: string) => Promise<boolean>;
  getReactionSummaries: typeof getReactionSummaries;
}

function defaultDeps(): GroupFeedDeps {
  return {
    postgres: getPostgresInstance(),
    notify: notifyGroupActivity,
    isInstanceAdmin,
    getReactionSummaries,
  };
}

export type FeedOutcome<T = null> =
  { status: 200 | 201; data: T } | { status: 400 | 403 | 404; message: string };

export interface Viewer {
  isAdmin: boolean;
  isSystem: boolean;
  /** May put new content into the group (post, share). */
  canShare: boolean;
  /** Archived: readable, but no posts, comments or shares. */
  isArchived: boolean;
  /** The project limits sharing and posting to admins (`share_policy = 'admins'`). */
  sharingAdminsOnly: boolean;
  /** `false`: the project switched the Austausch (posts) off. */
  austauschEnabled: boolean;
}

export async function getViewer(
  postgres: GroupFeedDeps['postgres'],
  groupId: string,
  userId: string,
  checkInstanceAdmin: (userId: string) => Promise<boolean> = isInstanceAdmin
): Promise<Viewer> {
  const viewer = await findViewer(postgres, groupId, userId, checkInstanceAdmin);
  if (!viewer) throw new Error('Du bist nicht Mitglied dieses Projekts.');
  return viewer;
}

/** Wie `getViewer`, aber `null` statt Wurf, wenn nicht Mitglied oder die Gruppe im Papierkorb liegt. */
export async function findViewer(
  postgres: Pick<GroupFeedDeps['postgres'], 'queryOne'>,
  groupId: string,
  userId: string,
  checkInstanceAdmin: (userId: string) => Promise<boolean> = isInstanceAdmin
): Promise<Viewer | null> {
  const row = (await postgres.queryOne(
    `SELECT gm.role, g.created_by, g.is_system, g.archived_at, g.share_policy, g.austausch_enabled
       FROM group_memberships gm
       JOIN groups g ON g.id = gm.group_id
      WHERE gm.group_id = $1 AND gm.user_id = $2 AND g.deleted_at IS NULL`,
    [groupId, userId],
    { table: 'group_memberships' }
  )) as {
    role: string;
    created_by: string | null;
    is_system: boolean | null;
    archived_at?: string | Date | null;
    share_policy?: 'members' | 'admins' | null;
    austausch_enabled?: boolean | null;
  } | null;
  if (!row) return null;
  const isAdmin = row.is_system
    ? await checkInstanceAdmin(userId)
    : row.role === 'admin' || row.created_by === userId;
  const sharingAdminsOnly = row.share_policy === 'admins' && !isAdmin;
  return {
    isAdmin,
    // Same rule as `assertCanShareToGroup`: in the system group, and in projects
    // with `share_policy = 'admins'`, only admins post.
    canShare: (!row.is_system || isAdmin) && !sharingAdminsOnly && row.archived_at == null,
    isSystem: !!row.is_system,
    isArchived: row.archived_at != null,
    sharingAdminsOnly,
    austauschEnabled: row.austausch_enabled !== false,
  };
}

interface ShareRow {
  id: string;
  shared_by_user_id: string | null;
}

async function getShare(
  postgres: GroupFeedDeps['postgres'],
  groupId: string,
  shareId: string
): Promise<ShareRow | null> {
  return (await postgres.queryOne(
    'SELECT id, shared_by_user_id FROM group_content_shares WHERE id = $1 AND group_id = $2',
    [shareId, groupId],
    { table: 'group_content_shares' }
  )) as ShareRow | null;
}

const SHARE_NOT_FOUND = { status: 404 as const, message: 'Beitrag nicht gefunden.' };

export async function updateGroupShare(
  input: {
    groupId: string;
    shareId: string;
    userId: string;
    pinned: boolean | null;
    note: string | null;
  },
  deps: GroupFeedDeps = defaultDeps()
): Promise<FeedOutcome> {
  const { groupId, shareId, userId, pinned, note } = input;
  const { postgres } = deps;
  const viewer = await getViewer(postgres, groupId, userId, deps.isInstanceAdmin);
  const share = await getShare(postgres, groupId, shareId);
  if (!share) return SHARE_NOT_FOUND;

  if (pinned != null && !viewer.isAdmin) {
    return { status: 403, message: 'Nur Admins können Beiträge anheften.' };
  }
  // Austausch aus: nichts Neues schreiben — eine Notiz entfernen geht weiter.
  if (note != null && note.trim() !== '' && !viewer.austauschEnabled) {
    return { status: 403, message: AUSTAUSCH_OFF_MESSAGE };
  }
  if (note != null && !viewer.isAdmin && share.shared_by_user_id !== userId) {
    return { status: 403, message: 'Nur wer geteilt hat, kann die Notiz ändern.' };
  }

  if (note != null) {
    await postgres.exec('UPDATE group_content_shares SET note = $1 WHERE id = $2', [
      note.trim() || null,
      shareId,
    ]);
  }

  if (pinned === true) {
    await postgres.exec(
      `UPDATE group_content_shares SET pinned_at = CURRENT_TIMESTAMP, pinned_by = $1
        WHERE id = $2 AND pinned_at IS NULL`,
      [userId, shareId]
    );
    await postgres.exec(
      `UPDATE group_content_shares SET pinned_at = NULL, pinned_by = NULL
        WHERE id IN (
          SELECT id FROM group_content_shares
           WHERE group_id = $1 AND pinned_at IS NOT NULL
           ORDER BY pinned_at DESC
           OFFSET $2
        )`,
      [groupId, GROUP_PIN_LIMIT]
    );
  } else if (pinned === false) {
    await postgres.exec(
      'UPDATE group_content_shares SET pinned_at = NULL, pinned_by = NULL WHERE id = $1',
      [shareId]
    );
  }

  return { status: 200, data: null };
}

interface CommentRow {
  id: string;
  share_id: string;
  parent_id: string | null;
  user_id: string | null;
  body: string;
  created_at: string | Date;
  author_name: string | null;
}

function toComment(r: CommentRow, reactions: ReactionSummary[]): GroupShareComment {
  return {
    id: r.id,
    shareId: r.share_id,
    parentId: r.parent_id,
    userId: r.user_id,
    authorName: r.author_name || 'Ehemaliges Mitglied',
    body: r.body,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    reactions,
  };
}

export async function listShareComments(
  input: { groupId: string; shareId: string; userId: string },
  deps: GroupFeedDeps = defaultDeps()
): Promise<FeedOutcome<GroupShareComment[]>> {
  const { groupId, shareId, userId } = input;
  const { postgres } = deps;
  await getViewer(postgres, groupId, userId, deps.isInstanceAdmin);
  if (!(await getShare(postgres, groupId, shareId))) return SHARE_NOT_FOUND;

  const rows = (await postgres.query(
    `SELECT c.id, c.share_id, c.parent_id, c.user_id, c.body, c.created_at,
            COALESCE(p.display_name, p.first_name) AS author_name
       FROM group_share_comments c
       LEFT JOIN profiles p ON p.id = c.user_id
      WHERE c.share_id = $1 AND c.group_id = $2
      ORDER BY c.created_at ASC`,
    [shareId, groupId],
    { table: 'group_share_comments' }
  )) as CommentRow[];
  const reactions = await deps.getReactionSummaries(
    'group_comment',
    rows.map((r) => r.id),
    userId
  );
  return { status: 200, data: rows.map((r) => toComment(r, reactions.get(r.id) ?? [])) };
}

export async function createShareComment(
  input: {
    groupId: string;
    shareId: string;
    userId: string;
    body: string;
    authorName: string;
    /** Antwort auf diesen Kommentar; eine Antwort auf eine Antwort hängt am selben Kommentar oben. */
    parentId?: string | null;
  },
  deps: GroupFeedDeps = defaultDeps()
): Promise<FeedOutcome<GroupShareComment>> {
  const { groupId, shareId, userId, authorName } = input;
  const body = input.body.trim();
  const { postgres } = deps;
  const viewer = await getViewer(postgres, groupId, userId, deps.isInstanceAdmin);
  if (viewer.isArchived) return { status: 403, message: ARCHIVED_PROJECT_READ_ONLY };
  if (!viewer.austauschEnabled) return { status: 403, message: AUSTAUSCH_OFF_MESSAGE };
  const share = await getShare(postgres, groupId, shareId);
  if (!share) return SHARE_NOT_FOUND;
  if (!body) return { status: 400, message: 'Kommentar ist leer.' };

  let parentId: string | null = null;
  if (input.parentId) {
    const parent = (await postgres.queryOne(
      'SELECT id, parent_id FROM group_share_comments WHERE id = $1 AND share_id = $2 AND group_id = $3',
      [input.parentId, shareId, groupId],
      { table: 'group_share_comments' }
    )) as { id: string; parent_id: string | null } | null;
    if (!parent) return { status: 404, message: 'Kommentar nicht gefunden.' };
    parentId = parent.parent_id ?? parent.id;
  }

  const row = (await postgres.queryOne(
    `INSERT INTO group_share_comments (share_id, group_id, user_id, body, parent_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, share_id, parent_id, user_id, body, created_at`,
    [shareId, groupId, userId, body, parentId],
    { table: 'group_share_comments' }
  )) as Omit<CommentRow, 'author_name'> | null;
  if (!row) throw new Error('Kommentar konnte nicht gespeichert werden.');

  // Eine Antwort erreicht nur die Leute in ihrem Thread, ein neuer Kommentar alle im Beitrag.
  const earlier = (await postgres.query(
    parentId
      ? `SELECT DISTINCT user_id FROM group_share_comments
          WHERE (id = $2 OR parent_id = $2) AND share_id = $1 AND user_id IS NOT NULL`
      : 'SELECT DISTINCT user_id FROM group_share_comments WHERE share_id = $1 AND user_id IS NOT NULL',
    parentId ? [shareId, parentId] : [shareId],
    { table: 'group_share_comments' }
  )) as Array<{ user_id: string }>;
  const recipients = [
    ...(share.shared_by_user_id ? [share.shared_by_user_id] : []),
    ...earlier.map((r) => r.user_id),
  ];
  void deps.notify({
    groupId,
    authorId: userId,
    authorName,
    body,
    isSystem: viewer.isSystem,
    // In der System-Gruppe erreicht @alle alle Nutzer*innen — nur für Instanz-Admins.
    // Unabhängig von der Teilen-Richtlinie: die betrifft Freigaben, nicht Kommentare.
    mayMentionAll: !viewer.isSystem || viewer.isAdmin,
    actionUrl: `/projekte/${groupId}?beitrag=${shareId}`,
    metadata: { shareId },
    base: {
      type: 'group_comment_added',
      title: parentId ? 'Neue Antwort' : 'Neuer Kommentar',
      recipients,
    },
  });

  return { status: 201, data: toComment({ ...row, author_name: authorName }, []) };
}

export async function deleteShareComment(
  input: { groupId: string; shareId: string; commentId: string; userId: string },
  deps: GroupFeedDeps = defaultDeps()
): Promise<FeedOutcome> {
  const { groupId, shareId, commentId, userId } = input;
  const { postgres } = deps;
  const viewer = await getViewer(postgres, groupId, userId, deps.isInstanceAdmin);
  const comment = (await postgres.queryOne(
    'SELECT user_id FROM group_share_comments WHERE id = $1 AND share_id = $2 AND group_id = $3',
    [commentId, shareId, groupId],
    { table: 'group_share_comments' }
  )) as { user_id: string | null } | null;
  if (!comment) return { status: 404, message: 'Kommentar nicht gefunden.' };
  if (!viewer.isAdmin && comment.user_id !== userId) {
    return { status: 403, message: 'Du kannst nur eigene Kommentare löschen.' };
  }
  await postgres.exec('DELETE FROM group_share_comments WHERE id = $1', [commentId]);
  return { status: 200, data: null };
}
