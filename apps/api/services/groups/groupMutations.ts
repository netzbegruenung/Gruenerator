/**
 * Group write operations (create / join by invite token / update info / set
 * visibility), extracted from the ts-rest handlers so both the HTTP routes
 * (`groupsContract/core.ts`, `groupsContract/discovery.ts`) and the chat
 * loop's `groups` tool share ONE code path — no duplicated SQL. Read-only
 * helpers live in the sibling `groupQueries.ts`.
 */
import crypto from 'crypto';

import {
  type CreateGroupBody,
  type GroupAudience,
  type GroupColor,
  type GroupSharePolicy,
  type LandesverbandId,
} from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';
import { v4 as uuidv4 } from 'uuid';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { type GroupRow } from '../../database/schema/groups.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { deleteFeed } from '../calendar/ics/feedRepository.js';
import { closeGroupCollabRooms } from '../collab/collabRooms.js';
import { forgetProjectMemories } from '../memory/index.js';
import { notifyGroupMembers } from '../notifications/index.js';
import { dismissGroup } from '../notifications/NotificationService.js';
import { PUBLIC_CONTENT_DISABLED } from '../user/personVisibility.js';

import { getPostgresAndCheckMembership } from './groupMembership.js';
import { removeMemberWolkeShares } from './groupShareWriter.js';
import { SYSTEM_GROUP_FORBIDDEN } from './systemGroup.js';

const log = createLogger('groupMutations');

/** The columns the create insert returns; `created_at` is a raw pg value. */
export type CreatedGroupRow = Pick<
  GroupRow,
  'id' | 'name' | 'description' | 'created_by' | 'join_token' | 'slug_suffix'
> & { created_at: string | Date | null };

/** Minimal group reference (matches `groupTokenRefSchema`: `{ id, name }`). */
export interface GroupTokenRef {
  id: string;
  name: string;
}

export interface JoinGroupOutcome {
  group: GroupTokenRef;
  alreadyMember: boolean;
}

/**
 * Create a group owned by `userId`: inserts the group + the creator's admin
 * membership in one transaction. Unlike the old inline handler, the caller's
 * `description` is persisted (the handler hard-coded `null`).
 */
export async function createGroupForUser(
  userId: string,
  input: CreateGroupBody
): Promise<CreatedGroupRow> {
  const name = input.name.trim();
  const joinToken = crypto.randomBytes(16).toString('hex');
  const groupId = uuidv4();
  const slugSuffix = generateSlugSuffix();
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();

  return postgres.transaction(async (client) => {
    const group = (await postgres.transactionQueryOne(
      client,
      `INSERT INTO groups (id, name, created_by, join_token, description, slug_suffix, group_type)
         VALUES ($1, $2, $3, $4, $5, $6, 'standard')
       RETURNING id, name, description, created_at, created_by, join_token, slug_suffix`,
      [groupId, name, userId, joinToken, input.description ?? null, slugSuffix]
    )) as CreatedGroupRow | null;

    if (!group) throw new Error('Failed to create group');

    await postgres.transactionExec(
      client,
      'INSERT INTO group_memberships (group_id, user_id, role) VALUES ($1, $2, $3)',
      [group.id, userId, 'admin']
    );

    return group;
  });
}

/**
 * Neuer Einladungslink für ein Projekt: der alte wird damit wertlos, auch in
 * schon verschickten Einladungs-Mails. Das System-Projekt hat keinen Link.
 * `null`, wenn kein lebendes Projekt getroffen wurde.
 */
export async function regenerateJoinToken(groupId: string): Promise<string | null> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();
  const row = (await postgres.queryOne(
    `UPDATE groups SET join_token = $2
      WHERE id = $1 AND deleted_at IS NULL AND COALESCE(is_system, FALSE) = FALSE
      RETURNING join_token`,
    [groupId, crypto.randomBytes(16).toString('hex')],
    { table: 'groups' }
  )) as { join_token: string } | null;
  return row?.join_token ?? null;
}

/** Resolve a group by its invite token (the `join_token` column). */
export async function getGroupByToken(joinToken: string): Promise<GroupTokenRef | null> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();
  return (await postgres.queryOne(
    'SELECT id, name FROM groups WHERE join_token = $1 AND deleted_at IS NULL',
    [joinToken.trim()],
    { table: 'groups' }
  )) as GroupTokenRef | null;
}

/**
 * Join a group by invite token as `userId`. Idempotent: an existing member is
 * returned with `alreadyMember: true` and no second insert. Returns `null` when
 * the token resolves to no group. Fires a `group_member_joined` notification.
 */
export async function joinGroupByToken(
  userId: string,
  joinToken: string,
  joinerName: string
): Promise<JoinGroupOutcome | null> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();

  const group = await getGroupByToken(joinToken);
  if (!group) return null;

  const existingMembership = await postgres.queryOne(
    'SELECT group_id FROM group_memberships WHERE group_id = $1 AND user_id = $2',
    [group.id, userId],
    { table: 'group_memberships' }
  );
  if (existingMembership) {
    return { group, alreadyMember: true };
  }

  await postgres.exec(
    'INSERT INTO group_memberships (group_id, user_id, role) VALUES ($1, $2, $3)',
    [group.id, userId, 'member']
  );

  void notifyGroupMembers({
    groupId: group.id,
    excludeUserId: userId,
    type: 'group_member_joined',
    title: 'Neues Mitglied',
    body: `${joinerName} ist „${group.name}" beigetreten`,
    actionUrl: `/gruppen/${group.id}`,
  }).catch(() => {});

  return { group, alreadyMember: false };
}

// ---------------------------------------------------------------------------
// Stammdaten und Sichtbarkeit — aus `groupsContract/core.ts` (updateInfo) und
// `groupsContract/discovery.ts` (setVisibility) gezogen, damit das `groups`-
// Werkzeug im Chat, der MCP-Server und die HTTP-Route denselben Pfad fahren.
// Statuscodes und Meldungen sind die der Handler; die übersetzen nur noch.
// ---------------------------------------------------------------------------

export interface UpdateGroupInfoInput {
  name?: string | null;
  description?: string | null;
  settings?: Record<string, unknown> | null;
  landesverband?: LandesverbandId | null;
  /** „Nur Projekt-Rezepte verwenden"; `undefined` leaves it alone. */
  recipesExclusive?: boolean;
  /** `null` clears the colour, `undefined` leaves it alone. */
  color?: GroupColor | null;
  chatsSharedDefault?: boolean;
  sharePolicy?: GroupSharePolicy;
  shareWriteDefault?: boolean;
  austauschEnabled?: boolean;
  /** Widgets für alle ohne eigene Anordnung; `null` = eingebauter Standard. */
  defaultWidgetLayout?: { main: string[]; side: string[] } | null;
}

export interface UpdateGroupInfoOutcome {
  status: 200 | 400 | 403;
  success: boolean;
  message: string;
}

/**
 * Name, Beschreibung und/oder Settings eines Projekts ändern — nur Admins und
 * die Gründer*in. `description: null` leert das Feld, `undefined` lässt es in
 * Ruhe (der Handler unterscheidet die beiden über `!== undefined`).
 */
export async function updateGroupInfo(
  groupId: string,
  userId: string,
  input: UpdateGroupInfoInput
): Promise<UpdateGroupInfoOutcome> {
  const { name, description, settings, landesverband, recipesExclusive, color } = input;
  const { chatsSharedDefault, sharePolicy, shareWriteDefault, austauschEnabled } = input;
  const { defaultWidgetLayout } = input;
  let postgres: ReturnType<typeof getPostgresInstance>;
  let isAdmin: boolean;
  try {
    ({ postgres, isAdmin } = await getPostgresAndCheckMembership(groupId, userId));
  } catch {
    return { status: 403, success: false, message: 'Du bist nicht Mitglied dieses Projekts.' };
  }
  if (!isAdmin) {
    return {
      status: 403,
      success: false,
      message: 'Keine Berechtigung zum Ändern der Projektdetails.',
    };
  }

  const updateFields: string[] = [];
  const updateValues: Array<string | boolean | null> = [];
  let paramIndex = 1;

  if (name != null) {
    if (!name.trim()) {
      return { status: 400, success: false, message: 'Projektname darf nicht leer sein.' };
    }
    updateFields.push(`name = $${paramIndex++}`);
    updateValues.push(name.trim());
  }
  if (description !== undefined) {
    updateFields.push(`description = $${paramIndex++}`);
    updateValues.push(description?.trim() || null);
  }
  if (settings != null) {
    updateFields.push(`settings = $${paramIndex++}`);
    updateValues.push(JSON.stringify(settings));
  }
  if (landesverband !== undefined) {
    updateFields.push(`landesverband = $${paramIndex++}`);
    updateValues.push(landesverband);
  }
  if (recipesExclusive !== undefined) {
    updateFields.push(`recipes_exclusive = $${paramIndex++}`);
    updateValues.push(recipesExclusive);
  }

  if (color !== undefined) {
    updateFields.push(`color = $${paramIndex++}`);
    updateValues.push(color);
  }
  if (chatsSharedDefault !== undefined) {
    updateFields.push(`chats_shared_default = $${paramIndex++}`);
    updateValues.push(chatsSharedDefault);
  }
  if (sharePolicy !== undefined) {
    updateFields.push(`share_policy = $${paramIndex++}`);
    updateValues.push(sharePolicy);
  }
  if (shareWriteDefault !== undefined) {
    updateFields.push(`share_write_default = $${paramIndex++}`);
    updateValues.push(shareWriteDefault);
  }
  if (austauschEnabled !== undefined) {
    updateFields.push(`austausch_enabled = $${paramIndex++}`);
    updateValues.push(austauschEnabled);
  }
  if (defaultWidgetLayout !== undefined) {
    updateFields.push(`default_widget_layout = $${paramIndex++}::jsonb`);
    updateValues.push(defaultWidgetLayout && JSON.stringify(defaultWidgetLayout));
  }

  if (updateFields.length === 0) {
    return { status: 400, success: false, message: 'Keine Änderungen angegeben.' };
  }

  updateValues.push(groupId);
  const result = await postgres.exec(
    `UPDATE groups SET ${updateFields.join(', ')} WHERE id = $${paramIndex}`,
    updateValues
  );
  if (result.changes === 0) throw new Error('Group not found or no changes made');

  return { status: 200, success: true, message: 'Projektdetails erfolgreich aktualisiert.' };
}

export interface GroupVisibility {
  is_public: boolean;
  audience: GroupAudience;
}

/**
 * Ein Projekt öffentlich listen (Beitrittsanfragen möglich) oder wieder
 * privat stellen. Die Mitgliedsprüfung wirft wie überall (Admin-Pflicht) —
 * der Handler macht daraus ein 403. `null` heißt: Gruppe nicht gefunden.
 */
export async function setGroupVisibility(
  groupId: string,
  userId: string,
  input: GroupVisibility
): Promise<GroupVisibility | null> {
  const { postgres, isSystem } = await getPostgresAndCheckMembership(groupId, userId, true);
  // Everyone is already in the system group; listing it publicly means nothing.
  if (isSystem) throw new Error(SYSTEM_GROUP_FORBIDDEN);
  if (input.is_public && !CURRENT_PRODUCT.publicContent) throw new Error(PUBLIC_CONTENT_DISABLED);
  return (await postgres.queryOne(
    `UPDATE groups SET is_public = $1, audience = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
     RETURNING is_public, audience`,
    [input.is_public, input.audience, groupId],
    { table: 'groups' }
  )) as GroupVisibility | null;
}

export interface RemoveMemberOutcome {
  status: 200 | 400 | 403 | 404;
  success: boolean;
  message: string;
  /** Projektname für die Benachrichtigung; nur bei 200 gesetzt. */
  groupName?: string;
}

/**
 * Ein anderes Mitglied aus einem Projekt entfernen — nur Admins, nicht sich
 * selbst (dafür gibt es „Verlassen"), nicht die Gründer*in, nicht den letzten
 * Admin, nie im System-Projekt. Wie beim Verlassen fällt nur die
 * Mitgliedszeile weg: Team-Chats bleiben beim Projekt, und die Besitzregel
 * (`ownsThreadSql`) entzieht der Person über die fehlende Mitgliedschaft die
 * Rechte; private Projekt-Chats bleiben bei ihr.
 */
export async function removeGroupMember(
  groupId: string,
  actorId: string,
  memberId: string
): Promise<RemoveMemberOutcome> {
  if (String(memberId) === String(actorId)) {
    return {
      status: 400,
      success: false,
      message: 'Dich selbst kannst du über „Projekt verlassen" entfernen.',
    };
  }

  let postgres: ReturnType<typeof getPostgresInstance>;
  let isSystem: boolean;
  try {
    ({ postgres, isSystem } = await getPostgresAndCheckMembership(groupId, actorId, true));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Keine Berechtigung für diese Aktion.';
    return { status: 403, success: false, message };
  }
  if (isSystem) return { status: 400, success: false, message: SYSTEM_GROUP_FORBIDDEN };

  const rows = (await postgres.query(
    `SELECT gm.user_id, gm.role, g.created_by, g.name
       FROM group_memberships gm
       JOIN groups g ON g.id = gm.group_id
      WHERE gm.group_id = $1 AND g.deleted_at IS NULL`,
    [groupId],
    { table: 'group_memberships' }
  )) as Array<{ user_id: string; role: string; created_by: string | null; name: string }>;

  const target = rows.find((r) => String(r.user_id) === String(memberId));
  if (!target) {
    return { status: 404, success: false, message: 'Mitglied nicht in diesem Projekt gefunden.' };
  }
  if (target.created_by && String(target.created_by) === String(memberId)) {
    return {
      status: 400,
      success: false,
      message: 'Die Projektersteller*in kann nicht entfernt werden.',
    };
  }
  const otherAdmins = rows.filter(
    (r) =>
      String(r.user_id) !== String(memberId) &&
      (r.role === 'admin' || String(r.created_by) === String(r.user_id))
  );
  if (target.role === 'admin' && otherAdmins.length === 0) {
    return {
      status: 400,
      success: false,
      message: 'Der letzte Admin kann nicht entfernt werden.',
    };
  }

  const result = await postgres.exec(
    'DELETE FROM group_memberships WHERE group_id = $1 AND user_id = $2',
    [groupId, memberId]
  );
  if (result.changes === 0) throw new Error('Mitgliedschaft konnte nicht entfernt werden.');
  void closeGroupCollabRooms(groupId, memberId);
  // Projekt-Gedächtnis: entries are bound to the membership.
  await forgetProjectMemories(memberId, groupId);
  // The person's subscription link to the project calendar goes with the membership. Never throws:
  // the steps below must run, and reading the link checks the membership anyway.
  await deleteFeed({ userId: memberId, groupId }).catch((err: unknown) =>
    log.error('[removeGroupMember] Kalender-Link nicht gelöscht', { groupId, err })
  );
  await removeMemberWolkeShares(groupId, memberId);
  // Die Person soll keine Benachrichtigungen eines Projekts behalten, das sie nicht mehr sieht.
  void dismissGroup(`group:${groupId}`, memberId).catch(() => {});
  // Wer entfernt wurde, darf nicht mit dem alten Link zurückkommen.
  try {
    await regenerateJoinToken(groupId);
  } catch (err) {
    log.error('[removeGroupMember] Einladungslink nicht erneuert', { groupId, err });
  }

  return {
    status: 200,
    success: true,
    message: 'Mitglied entfernt.',
    groupName: target.name,
  };
}

/**
 * Ein Projekt archivieren bzw. wiederherstellen — nur Admins, nie das
 * System-Projekt. Archiviert heißt: Chats und Inhalte bleiben, das Projekt
 * verlässt die Hauptlisten und ist schreibgeschützt (Schreibwege laufen über
 * `assertCanShareToGroup` bzw. `findViewer`). Wirft bei fehlenden Rechten wie
 * die Mitgliedsprüfung; der Handler macht daraus ein 403.
 */
export async function setGroupArchived(
  groupId: string,
  userId: string,
  archived: boolean
): Promise<{ status: 200 | 400; success: boolean; message: string }> {
  const { postgres, isSystem } = await getPostgresAndCheckMembership(groupId, userId, true);
  if (isSystem) return { status: 400, success: false, message: SYSTEM_GROUP_FORBIDDEN };
  await postgres.exec(
    `UPDATE groups SET archived_at = ${archived ? 'COALESCE(archived_at, CURRENT_TIMESTAMP)' : 'NULL'}
      WHERE id = $1 AND deleted_at IS NULL`,
    [groupId]
  );
  // Archiviert deckelt Projekt- und geteilte Websites auf Lesen; offene Räume behalten ihre Rechte.
  if (archived) void closeGroupCollabRooms(groupId, null);
  return {
    status: 200,
    success: true,
    message: archived ? 'Projekt archiviert.' : 'Projekt wiederhergestellt.',
  };
}
