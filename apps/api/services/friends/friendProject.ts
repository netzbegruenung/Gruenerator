/**
 * Ein Friend arbeitet in höchstens einem Projekt. Die Verknüpfung ist das
 * Projekt seines Threads (`chat_threads.group_id`) — dieselbe Spalte, über die
 * jeder Projekt-Chat Anweisungen, Dateien, Notebooks, Rezepte und das
 * Projekt-Gedächtnis bekommt (`projectThreadScopeSql`). Der Chat mit dem Friend
 * braucht dafür also nichts Eigenes; der proaktive Lauf liest dasselbe über
 * `loadProjectRunContext`.
 *
 * Was das Projekt für den Friend vorgibt (wofür gepostet wird, Account,
 * Landesverband), steht in `friend_project_defaults` und gilt nach dem eigenen
 * Wert der Person. Ändern dürfen es nur Admins des Projekts.
 *
 * Bewusst nicht: ein Friend-Thread wird damit nicht im Projekt geteilt. Ein
 * Zugriff anderer Mitglieder entsteht nur über `group_content_shares`, und die
 * Teilen-Routen lehnen Friend-Threads ab (#6484).
 */
import {
  type FriendId,
  type FriendProjectDefaults,
  type FriendProjectOption,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getPostgresAndCheckMembership } from '../groups/groupMembership.js';
import { getActiveProjectName, getProjectTaskTarget } from '../groups/projectRunContext.js';

import { ensureFriendThread } from './friendThread.js';

export type FriendProjectInfo = NonNullable<SocialFriendSettingsResponse['project']>;

const NO_DEFAULTS: FriendProjectDefaults = { postsFor: null, account: null, landesverband: null };

/** Aktive, nicht archivierte Projekte der Person; das System-Projekt ist kein Arbeitsort eines Friends. */
export async function listFriendProjectOptions(userId: string): Promise<FriendProjectOption[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT g.id, g.name
       FROM groups g
       JOIN group_memberships gm ON gm.group_id = g.id AND gm.user_id = $1 AND gm.is_active = TRUE
      WHERE g.deleted_at IS NULL AND g.archived_at IS NULL AND COALESCE(g.is_system, FALSE) = FALSE
        AND COALESCE(g.is_active, TRUE) = TRUE
      ORDER BY g.name ASC`,
    [userId]
  )) as Array<{ id: string; name: string }>;
  return rows.map((r) => ({ id: String(r.id), name: String(r.name) }));
}

/** Das Projekt des Friend-Threads, roh — ob die Person noch Mitglied ist, prüft der Aufrufer. */
export async function friendThreadProjectId(
  userId: string,
  friendId: FriendId
): Promise<string | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT group_id FROM chat_threads
     WHERE user_id = $1 AND friend_id = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [userId, friendId]
  )) as Array<{ group_id: string | null }>;
  return rows[0]?.group_id ?? null;
}

export async function getFriendProjectDefaults(
  groupId: string,
  friendId: FriendId
): Promise<FriendProjectDefaults> {
  const row = (await getPostgresInstance().queryOne(
    `SELECT posts_for, account, landesverband FROM friend_project_defaults
     WHERE group_id = $1 AND friend_id = $2`,
    [groupId, friendId]
  )) as {
    posts_for: string | null;
    account: string | null;
    landesverband: FriendProjectDefaults['landesverband'];
  } | null;
  if (!row) return NO_DEFAULTS;
  return { postsFor: row.posts_for, account: row.account, landesverband: row.landesverband };
}

/**
 * Das verknüpfte Projekt, wie die Einstellungen es zeigen — `null`, wenn keins
 * verknüpft ist oder die Person dort nicht mehr aktives Mitglied ist (dann läuft
 * der Friend wie ohne Projekt, dieselbe Regel wie im Projekt-Chat).
 */
export async function readFriendProject(
  userId: string,
  friendId: FriendId
): Promise<FriendProjectInfo | null> {
  const groupId = await friendThreadProjectId(userId, friendId);
  if (!groupId) return null;
  const name = await getActiveProjectName(groupId, userId);
  if (!name) return null;
  const [membership, defaults] = await Promise.all([
    getPostgresAndCheckMembership(groupId, userId).catch(() => null),
    getFriendProjectDefaults(groupId, friendId),
  ]);
  return { id: groupId, name, canEditDefaults: membership?.isAdmin === true, defaults };
}

export type SetFriendProjectResult = 'ok' | 'not_member' | 'archived';

/** Verknüpft den Friend mit einem Projekt (`null` löst die Verknüpfung). Legt den Thread an, falls er fehlt. */
export async function setFriendProject(
  userId: string,
  friendId: FriendId,
  groupId: string | null
): Promise<SetFriendProjectResult> {
  if (groupId) {
    const target = await getProjectTaskTarget(groupId, userId);
    if (target !== 'ok') return target;
    const options = await listFriendProjectOptions(userId);
    if (!options.some((o) => o.id === groupId)) return 'not_member';
  }
  const thread = await ensureFriendThread(userId, friendId);
  await getPostgresInstance().query(
    `UPDATE chat_threads SET group_id = $3 WHERE id = $1 AND user_id = $2`,
    [thread.threadId, userId, groupId]
  );
  return 'ok';
}

/** Nur Admins des Projekts (`forbidden` sonst, auch für Nicht-Mitglieder). */
export async function setFriendProjectDefaults(
  userId: string,
  friendId: FriendId,
  groupId: string,
  values: FriendProjectDefaults
): Promise<'ok' | 'forbidden'> {
  const membership = await getPostgresAndCheckMembership(groupId, userId).catch(() => null);
  if (!membership?.isAdmin) return 'forbidden';
  const blank = (v: string | null) => v?.trim() || null;
  await getPostgresInstance().query(
    `INSERT INTO friend_project_defaults (group_id, friend_id, posts_for, account, landesverband, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (group_id, friend_id) DO UPDATE SET
       posts_for = EXCLUDED.posts_for, account = EXCLUDED.account,
       landesverband = EXCLUDED.landesverband, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [groupId, friendId, blank(values.postsFor), blank(values.account), values.landesverband, userId]
  );
  return 'ok';
}
