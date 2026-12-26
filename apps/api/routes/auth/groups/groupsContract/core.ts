/**
 * Core group CRUD / membership / link routes (migrated 1:1 from the legacy raw
 * routes). Each handler is bound to its contract route via `s.route(...)` so the
 * spread into `s.router(...)` in `index.ts` stays fully type-inferred.
 */

import crypto from 'crypto';

import { groupsContract } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';

import { PRIMARY_URL } from '../../../../config/domains.js';
import { getPostgresInstance } from '../../../../database/services/PostgresService.js';
import { closeGroupCollabRooms } from '../../../../services/collab/collabRooms.js';
import { sendGroupInviteEmail } from '../../../../services/email/index.js';
import {
  getProjectInstructions,
  setProjectInstructions,
} from '../../../../services/groups/groupInstructions.js';
import {
  createGroupForUser,
  joinGroupByToken,
  regenerateJoinToken,
  removeGroupMember,
  setGroupArchived,
  updateGroupInfo,
} from '../../../../services/groups/groupMutations.js';
import { removeMemberWolkeShares } from '../../../../services/groups/groupShareWriter.js';
import { trashGroup } from '../../../../services/groups/groupTrash.js';
import { markGroupSeen, setGroupViewPrefs } from '../../../../services/groups/projectMemberView.js';
import { teamChatShareExistsSql } from '../../../../services/groups/projectThreadScope.js';
import { SYSTEM_GROUP_FORBIDDEN } from '../../../../services/groups/systemGroup.js';
import { forgetProjectMemories } from '../../../../services/memory/index.js';
import {
  createNotification,
  notifyGroupMembers,
} from '../../../../services/notifications/index.js';
import { isInstanceAdmin } from '../../../../utils/adminAuthz.js';
import { getPostgresAndCheckMembership } from '../groupCore.js';

import {
  s,
  log,
  getUserId,
  toIsoOrNull,
  groupErrorResponse,
  type StoredGroupLink,
} from './shared.js';

import type { UserProfile } from '../../../../services/user/types.js';
import type {
  GroupColor,
  GroupEmailNotifications,
  GroupLinkBody,
  GroupSharePolicy,
  LandesverbandId,
} from '@gruenerator/contracts';
import type { Request } from 'express';

/**
 * Write the caller's own project email setting. `notifications_muted` is the F0
 * mirror of 'none', kept in sync for shipped mobile binaries that still read it.
 */
async function writeGroupEmailSetting(
  args: { req: Request; params: { groupId: string } },
  level: GroupEmailNotifications
) {
  try {
    const userId = getUserId(args.req);
    const postgres = getPostgresInstance();
    await postgres.ensureInitialized();

    const result = await postgres.exec(
      `UPDATE group_memberships SET email_notifications = $1, notifications_muted = ($1 = 'none')
        WHERE group_id = $2 AND user_id = $3`,
      [level, args.params.groupId, userId]
    );

    if (result.changes === 0) {
      return {
        status: 404 as const,
        body: { success: false as const, message: 'Du bist nicht Mitglied dieses Projekts.' },
      };
    }
    return { status: 200 as const };
  } catch (error) {
    log.error('[groupsContract.writeGroupEmailSetting] Error:', error);
    return {
      status: 500 as const,
      body: {
        success: false as const,
        message: 'Fehler beim Aktualisieren der Benachrichtigungen.',
      },
    };
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const coreRoutes = {
  listUserGroups: s.route(groupsContract.listUserGroups, async (args) => {
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();
      await postgres.ensureInitialized();

      const memberships = (await postgres.query(
        'SELECT group_id, role, joined_at FROM group_memberships WHERE user_id = $1',
        [userId],
        { table: 'group_memberships' }
      )) as Array<{ group_id: string; role: string; joined_at: string | Date }>;

      if (!memberships || memberships.length === 0) {
        return { status: 200 as const, body: { success: true as const, groups: [] } };
      }

      const groupIds = memberships.map((m) => m.group_id);
      const groupsData = (await postgres.query(
        `SELECT g.id, g.name, g.description, g.created_at, g.created_by, g.join_token, g.settings,
                g.avatar_url, g.links, g.slug_suffix, g.group_type, g.is_system, g.archived_at, g.color,
                (SELECT COUNT(*)::int FROM group_memberships gm WHERE gm.group_id = g.id) AS member_count,
                GREATEST(
                  g.created_at,
                  (SELECT MAX(gp.created_at) FROM group_posts gp WHERE gp.group_id = g.id),
                  (SELECT MAX(gcs.shared_at) FROM group_content_shares gcs WHERE gcs.group_id = g.id),
                  (SELECT MAX(gsc.created_at) FROM group_share_comments gsc WHERE gsc.group_id = g.id),
                  -- Friend threads are listed under „Friends“, not in the project,
                  -- and their daily message would lift the project every day.
                  (SELECT MAX(ct.updated_at) FROM chat_threads ct
                    WHERE ct.group_id = g.id AND ct.deleted_at IS NULL AND ct.friend_id IS NULL
                      AND (ct.user_id::text = $2::text OR ${teamChatShareExistsSql('ct', 'g.id')}))
                ) AS last_activity_at
           FROM groups g WHERE g.id = ANY($1) AND g.deleted_at IS NULL
          ORDER BY last_activity_at DESC, g.created_at DESC`, // zuletzt aktives Projekt zuerst
        [groupIds, userId],
        { table: 'groups' }
      )) as Array<{
        id: string;
        name: string;
        description: string | null;
        created_at: string | Date | null;
        created_by: string | null;
        join_token: string | null;
        settings: Record<string, unknown> | null;
        avatar_url: string | null;
        links: StoredGroupLink[] | null;
        slug_suffix: string | null;
        group_type: 'standard' | 'personal' | null;
        is_system: boolean | null;
        archived_at: string | Date | null;
        color: GroupColor | null;
        member_count: number;
        last_activity_at: string | Date | null;
      }>;

      // The system group has no group admins; only instance admins act there.
      const instanceAdmin = groupsData.some((g) => g.is_system)
        ? await isInstanceAdmin(userId)
        : false;

      const byId = new Map(memberships.map((m) => [m.group_id, m]));
      const groups = (groupsData || []).map((group) => {
        const m = byId.get(group.id);
        const role = m?.role || 'member';
        const isSystem = Boolean(group.is_system);
        return {
          id: group.id,
          name: group.name,
          description: group.description ?? null,
          created_at: toIsoOrNull(group.created_at),
          created_by: group.created_by ?? null,
          // Der Link ist ein Beitritts-Geheimnis: nur Admins bekommen ihn.
          join_token:
            !isSystem && (group.created_by === userId || role === 'admin')
              ? (group.join_token ?? null)
              : null,
          settings: group.settings ?? null,
          avatar_url: group.avatar_url ?? null,
          links: group.links ?? null,
          role,
          joined_at: toIsoOrNull(m?.joined_at),
          isAdmin: isSystem ? instanceAdmin : group.created_by === userId || role === 'admin',
          group_type: group.group_type ?? 'standard',
          is_system: isSystem,
          // No member info in the system group — everyone is in it.
          member_count: isSystem ? 0 : group.member_count,
          slug_suffix: group.slug_suffix ?? null,
          archived_at: toIsoOrNull(group.archived_at),
          color: group.color ?? null,
          last_activity_at: toIsoOrNull(group.last_activity_at),
        };
      });

      return { status: 200 as const, body: { success: true as const, groups } };
    } catch (error) {
      log.error('[groupsContract.listUserGroups] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Laden der Projekte.' },
      };
    }
  }),

  resolveGroup: s.route(groupsContract.resolveGroup, async (args) => {
    try {
      const input = args.params.slugOrId;
      const postgres = getPostgresInstance();
      await postgres.ensureInitialized();

      const suffix = extractSlugSuffix(input);
      // Without a suffix the input can only be a raw UUID; reject anything else
      // before the query, where a non-UUID would crash the id cast.
      if (!suffix && !UUID_RE.test(input)) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Projekt nicht gefunden.' },
        };
      }

      const row = (await postgres.queryOne(
        suffix
          ? 'SELECT id FROM groups WHERE slug_suffix = $1 AND deleted_at IS NULL'
          : 'SELECT id FROM groups WHERE id = $1 AND deleted_at IS NULL',
        [suffix ?? input],
        { table: 'groups' }
      )) as { id: string } | null;

      if (!row) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Projekt nicht gefunden.' },
        };
      }

      return { status: 200 as const, body: { success: true as const, id: row.id } };
    } catch (error) {
      log.error('[groupsContract.resolveGroup] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Auflösen des Projekts.' },
      };
    }
  }),

  createGroup: s.route(groupsContract.createGroup, async (args) => {
    try {
      const userId = getUserId(args.req);
      const newGroup = await createGroupForUser(userId, args.body);

      return {
        status: 200 as const,
        body: {
          success: true as const,
          group: {
            id: newGroup.id,
            name: newGroup.name,
            description: newGroup.description ?? null,
            created_at: toIsoOrNull(newGroup.created_at),
            created_by: newGroup.created_by ?? null,
            join_token: newGroup.join_token ?? null,
            role: 'admin',
            isAdmin: true,
            joined_at: new Date().toISOString(),
            slug_suffix: newGroup.slug_suffix ?? null,
          },
        },
      };
    } catch (error) {
      log.error('[groupsContract.createGroup] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Erstellen des Projekts.' },
      };
    }
  }),

  deleteGroup: s.route(groupsContract.deleteGroup, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const result = await trashGroup(userId, groupId);

      if (result === 'not_found') {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Projekt nicht gefunden.' },
        };
      }
      if (result === 'system') {
        return {
          status: 403 as const,
          body: { success: false as const, message: SYSTEM_GROUP_FORBIDDEN },
        };
      }
      if (result === 'forbidden') {
        return {
          status: 403 as const,
          body: {
            success: false as const,
            message: 'Keine Berechtigung zum Löschen dieses Projekts.',
          },
        };
      }

      return {
        status: 200 as const,
        body: { success: true as const, message: 'Projekt erfolgreich gelöscht.' },
      };
    } catch (error) {
      log.error('[groupsContract.deleteGroup] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Löschen des Projekts.' },
      };
    }
  }),

  getDetails: s.route(groupsContract.getDetails, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();
      await postgres.ensureInitialized();

      const row = (await postgres.queryOne(
        `SELECT gm.role, gm.joined_at, gm.email_notifications,
                gm.last_seen_at, gm.hidden_sidebar_cards, gm.widget_order, gm.start_view,
                gm.show_chats_tab, gm.main_widgets,
                g.id, g.name, g.description, g.created_at, g.created_by, g.join_token,
                g.settings, g.avatar_url, g.links, g.is_public, g.audience, g.slug_suffix,
                g.group_type, g.is_system, g.landesverband, g.recipes_exclusive, g.archived_at, g.color,
                g.chats_shared_default, g.share_policy, g.share_write_default, g.austausch_enabled,
                g.default_widget_layout
           FROM group_memberships gm
           JOIN groups g ON g.id = gm.group_id
          WHERE gm.group_id = $1 AND gm.user_id = $2 AND g.deleted_at IS NULL`,
        [groupId, userId],
        { table: 'group_memberships' }
      )) as {
        role: string;
        joined_at: string | Date | null;
        email_notifications: GroupEmailNotifications;
        last_seen_at: string | Date | null;
        hidden_sidebar_cards: string[] | null;
        widget_order: string[] | null;
        start_view: string | null;
        show_chats_tab: boolean | null;
        main_widgets: string[] | null;
        id: string;
        name: string;
        description: string | null;
        created_at: string | Date | null;
        created_by: string | null;
        join_token: string | null;
        settings: Record<string, unknown> | null;
        avatar_url: string | null;
        links: StoredGroupLink[] | null;
        is_public: boolean | null;
        audience: 'de-DE' | 'de-AT' | 'all' | null;
        slug_suffix: string | null;
        group_type: 'standard' | 'personal' | null;
        is_system: boolean | null;
        landesverband: LandesverbandId | null;
        recipes_exclusive: boolean | null;
        archived_at: string | Date | null;
        color: GroupColor | null;
        chats_shared_default: boolean | null;
        share_policy: GroupSharePolicy | null;
        share_write_default: boolean | null;
        austausch_enabled: boolean | null;
        default_widget_layout: { main: string[]; side: string[] } | null;
      } | null;

      if (!row) {
        return {
          status: 403 as const,
          body: { success: false as const, message: 'Du bist nicht Mitglied dieses Projekts.' },
        };
      }

      const isSystem = Boolean(row.is_system);
      const isAdmin = isSystem
        ? await isInstanceAdmin(userId)
        : row.role === 'admin' || row.created_by === userId;

      return {
        status: 200 as const,
        body: {
          success: true as const,
          group: {
            id: row.id,
            name: row.name,
            description: row.description ?? null,
            created_at: toIsoOrNull(row.created_at),
            created_by: row.created_by ?? null,
            join_token: !isSystem && isAdmin ? (row.join_token ?? null) : null,
            settings: row.settings ?? null,
            avatar_url: row.avatar_url ?? null,
            links: row.links ?? [],
            is_public: row.is_public ?? false,
            audience: row.audience ?? 'all',
            group_type: row.group_type ?? 'standard',
            is_system: isSystem,
            slug_suffix: row.slug_suffix ?? null,
            landesverband: row.landesverband ?? null,
            recipes_exclusive: row.recipes_exclusive ?? false,
            archived_at: toIsoOrNull(row.archived_at),
            color: row.color ?? null,
            chats_shared_default: row.chats_shared_default ?? true,
            share_policy: row.share_policy ?? 'members',
            share_write_default: row.share_write_default ?? true,
            austausch_enabled: row.austausch_enabled ?? true,
            default_widget_layout: row.default_widget_layout ?? null,
          },
          membership: {
            role: row.role,
            joined_at: toIsoOrNull(row.joined_at),
            isAdmin,
            notifications_muted: row.email_notifications === 'none',
            email_notifications: row.email_notifications,
            last_seen_at: toIsoOrNull(row.last_seen_at),
            hidden_sidebar_cards: row.hidden_sidebar_cards ?? [],
            widget_order: row.widget_order ?? [],
            start_view: row.start_view ?? null,
            show_chats_tab: row.show_chats_tab === true,
            main_widgets: row.main_widgets ?? ['aktivitaet'],
          },
        },
      };
    } catch (error) {
      log.error('[groupsContract.getDetails] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Laden der Projektdetails.' },
      };
    }
  }),

  updateInfo: s.route(groupsContract.updateInfo, async (args) => {
    const { groupId } = args.params;
    const { name, description, settings, landesverband, recipesExclusive, color } = args.body;
    const { chatsSharedDefault, sharePolicy, shareWriteDefault, austauschEnabled } = args.body;
    const { defaultWidgetLayout } = args.body;
    try {
      const userId = getUserId(args.req);
      const outcome = await updateGroupInfo(groupId, userId, {
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(settings !== undefined ? { settings } : {}),
        ...(landesverband !== undefined ? { landesverband } : {}),
        ...(recipesExclusive !== undefined ? { recipesExclusive } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(chatsSharedDefault !== undefined ? { chatsSharedDefault } : {}),
        ...(sharePolicy !== undefined ? { sharePolicy } : {}),
        ...(shareWriteDefault !== undefined ? { shareWriteDefault } : {}),
        ...(austauschEnabled !== undefined ? { austauschEnabled } : {}),
        ...(defaultWidgetLayout !== undefined ? { defaultWidgetLayout } : {}),
      });
      switch (outcome.status) {
        case 200:
          return {
            status: 200 as const,
            body: { success: true as const, message: outcome.message },
          };
        case 400:
          return {
            status: 400 as const,
            body: { success: false as const, message: outcome.message },
          };
        case 403:
          return {
            status: 403 as const,
            body: { success: false as const, message: outcome.message },
          };
      }
    } catch (error) {
      log.error('[groupsContract.updateInfo] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Aktualisieren der Projektdetails.' },
      };
    }
  }),

  getGroupInstructions: s.route(groupsContract.getGroupInstructions, async (args) => {
    try {
      const result = await getProjectInstructions(args.params.groupId, getUserId(args.req));
      return { status: 200 as const, body: { success: true as const, ...result } };
    } catch (error) {
      return groupErrorResponse(
        'getGroupInstructions',
        'Fehler beim Laden der Anweisungen.',
        error
      );
    }
  }),

  setGroupInstructions: s.route(groupsContract.setGroupInstructions, async (args) => {
    try {
      const result = await setProjectInstructions(
        args.params.groupId,
        getUserId(args.req),
        args.body.instructions
      );
      return { status: 200 as const, body: { success: true as const, ...result } };
    } catch (error) {
      return groupErrorResponse(
        'setGroupInstructions',
        'Fehler beim Speichern der Anweisungen.',
        error
      );
    }
  }),

  updateName: s.route(groupsContract.updateName, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const name = args.body.name;
      if (!name?.trim()) {
        return {
          status: 400 as const,
          body: { success: false as const, message: 'Projektname ist erforderlich.' },
        };
      }
      const { postgres } = await getPostgresAndCheckMembership(groupId, userId, true);
      const result = await postgres.exec('UPDATE groups SET name = $1 WHERE id = $2', [
        name.trim(),
        groupId,
      ]);
      if (result.changes === 0) throw new Error('Group not found or no changes made');
      return {
        status: 200 as const,
        body: { success: true as const, message: 'Projektname erfolgreich aktualisiert.' },
      };
    } catch (error) {
      return groupErrorResponse(
        'updateName',
        'Fehler beim Aktualisieren des Projektnamens.',
        error
      );
    }
  }),

  verifyToken: s.route(groupsContract.verifyToken, async (args) => {
    const { joinToken } = args.params;
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();
      await postgres.ensureInitialized();

      if (!joinToken?.trim()) {
        return {
          status: 400 as const,
          body: { success: false as const, message: 'Beitritts-Token ist erforderlich.' },
        };
      }

      const group = (await postgres.queryOne(
        'SELECT id, name FROM groups WHERE join_token = $1 AND deleted_at IS NULL',
        [joinToken.trim()],
        { table: 'groups' }
      )) as { id: string; name: string } | null;

      if (!group) {
        return {
          status: 404 as const,
          body: {
            success: false as const,
            message: 'Ungültiger oder abgelaufener Einladungslink.',
          },
        };
      }

      const existingMembership = await postgres.queryOne(
        'SELECT group_id FROM group_memberships WHERE group_id = $1 AND user_id = $2',
        [group.id, userId],
        { table: 'group_memberships' }
      );

      return {
        status: 200 as const,
        body: { success: true as const, group, alreadyMember: !!existingMembership },
      };
    } catch (error) {
      log.error('[groupsContract.verifyToken] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Überprüfen des Einladungslinks.' },
      };
    }
  }),

  joinByToken: s.route(groupsContract.joinByToken, async (args) => {
    try {
      const userId = getUserId(args.req);
      const { joinToken } = args.body;
      const joinerName = (args.req.user as UserProfile | undefined)?.display_name || 'Jemand';

      const outcome = await joinGroupByToken(userId, joinToken, joinerName);

      if (!outcome) {
        return {
          status: 404 as const,
          body: {
            success: false as const,
            message: 'Ungültiger oder abgelaufener Einladungslink.',
          },
        };
      }

      return {
        status: 200 as const,
        body: {
          success: true as const,
          group: outcome.group,
          alreadyMember: outcome.alreadyMember,
          message: outcome.alreadyMember
            ? 'Du bist bereits Mitglied dieses Projekts.'
            : `Erfolgreich dem Projekt "${outcome.group.name}" beigetreten.`,
        },
      };
    } catch (error) {
      log.error('[groupsContract.joinByToken] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Beitritt zum Projekt.' },
      };
    }
  }),

  regenerateJoinToken: s.route(groupsContract.regenerateJoinToken, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      let isSystem: boolean;
      try {
        ({ isSystem } = await getPostgresAndCheckMembership(groupId, userId, true));
      } catch {
        return {
          status: 403 as const,
          body: {
            success: false as const,
            message: 'Nur Admins können den Einladungslink erneuern.',
          },
        };
      }
      if (isSystem) {
        return {
          status: 400 as const,
          body: { success: false as const, message: SYSTEM_GROUP_FORBIDDEN },
        };
      }
      const token = await regenerateJoinToken(groupId);
      if (!token) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Projekt nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { success: true as const, join_token: token } };
    } catch (error) {
      log.error('[groupsContract.regenerateJoinToken] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Erneuern des Einladungslinks.' },
      };
    }
  }),

  invite: s.route(groupsContract.invite, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const inviterName = (args.req.user as UserProfile | undefined)?.display_name || 'Jemand';

      let postgres: ReturnType<typeof getPostgresInstance>;
      try {
        ({ postgres } = await getPostgresAndCheckMembership(groupId, userId, true));
      } catch {
        return {
          status: 403 as const,
          body: {
            success: false as const,
            message: 'Keine Berechtigung, zu diesem Projekt einzuladen.',
          },
        };
      }

      const group = (await postgres.queryOne(
        'SELECT name, join_token FROM groups WHERE id = $1 AND deleted_at IS NULL',
        [groupId],
        { table: 'groups' }
      )) as { name: string; join_token: string | null } | null;

      if (!group?.join_token) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Projekt nicht gefunden.' },
        };
      }

      const joinUrl = `${PRIMARY_URL}/join-group/${group.join_token}`;
      // Dedupe + normalize; Zod already validated format and the ≤50 cap.
      const emails = Array.from(
        new Set(args.body.emails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      );

      const results = await Promise.all(
        emails.map((email) =>
          sendGroupInviteEmail({
            recipientEmail: email,
            groupName: group.name,
            inviterName,
            joinUrl,
          })
        )
      );

      const failed = emails.filter((_, i) => !results[i]);
      return {
        status: 200 as const,
        body: { success: true as const, sent: emails.length - failed.length, failed },
      };
    } catch (error) {
      log.error('[groupsContract.invite] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Versenden der Einladungen.' },
      };
    }
  }),

  leaveGroup: s.route(groupsContract.leaveGroup, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();
      await postgres.ensureInitialized();

      const row = (await postgres.queryOne(
        `SELECT gm.role, g.created_by, g.name, g.is_system
           FROM group_memberships gm
           JOIN groups g ON g.id = gm.group_id
          WHERE gm.group_id = $1 AND gm.user_id = $2 AND g.deleted_at IS NULL`,
        [groupId, userId],
        { table: 'group_memberships' }
      )) as { role: string; created_by: string; name: string; is_system: boolean | null } | null;

      if (!row) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Du bist nicht Mitglied dieses Projekts.' },
        };
      }

      if (row.is_system) {
        return {
          status: 400 as const,
          body: {
            success: false as const,
            message:
              'Das Grünerator-Projekt kann nicht verlassen werden. Du kannst es stummschalten.',
          },
        };
      }

      if (String(row.created_by) === String(userId)) {
        return {
          status: 400 as const,
          body: {
            success: false as const,
            message:
              'Als Projektersteller*in kannst du das Projekt nicht verlassen. Lösche es stattdessen.',
          },
        };
      }

      const result = await postgres.exec(
        'DELETE FROM group_memberships WHERE group_id = $1 AND user_id = $2',
        [groupId, userId]
      );
      if (result.changes === 0) throw new Error('Mitgliedschaft konnte nicht entfernt werden.');
      void closeGroupCollabRooms(groupId, userId);
      // Projekt-Gedächtnis: entries are bound to the membership.
      await forgetProjectMemories(userId, groupId);
      await removeMemberWolkeShares(groupId, userId);

      const leaverName = (args.req.user as UserProfile | undefined)?.display_name || 'Jemand';
      void notifyGroupMembers({
        groupId,
        excludeUserId: userId,
        type: 'group_member_left',
        title: 'Mitglied ausgetreten',
        body: `${leaverName} hat „${row.name}" verlassen`,
        actionUrl: `/gruppen/${groupId}`,
      }).catch(() => {});

      return {
        status: 200 as const,
        body: { success: true as const, message: 'Projekt erfolgreich verlassen.' },
      };
    } catch (error) {
      log.error('[groupsContract.leaveGroup] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Verlassen des Projekts.' },
      };
    }
  }),

  // F0: shipped mobile binaries still toggle this. Muting maps to 'none',
  // unmuting to the default 'mentions'.
  setGroupMute: s.route(groupsContract.setGroupMute, async (args) => {
    const { muted } = args.body;
    const result = await writeGroupEmailSetting(args, muted ? 'none' : 'mentions');
    if (result.status !== 200) return result;
    return { status: 200 as const, body: { success: true as const, muted } };
  }),

  setGroupEmailNotifications: s.route(groupsContract.setGroupEmailNotifications, async (args) => {
    const { level } = args.body;
    const result = await writeGroupEmailSetting(args, level);
    if (result.status !== 200) return result;
    return { status: 200 as const, body: { success: true as const, level } };
  }),

  markGroupSeen: s.route(groupsContract.markGroupSeen, async (args) => {
    try {
      const result = await markGroupSeen(args.params.groupId, getUserId(args.req));
      if (!result) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Du bist nicht Mitglied dieses Projekts.' },
        };
      }
      return { status: 200 as const, body: { success: true as const, ...result } };
    } catch (error) {
      log.error('[groupsContract.markGroupSeen] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Speichern.' },
      };
    }
  }),

  setGroupViewPrefs: s.route(groupsContract.setGroupViewPrefs, async (args) => {
    try {
      const result = await setGroupViewPrefs(args.params.groupId, getUserId(args.req), args.body);
      if (!result) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Du bist nicht Mitglied dieses Projekts.' },
        };
      }
      return { status: 200 as const, body: { success: true as const, ...result } };
    } catch (error) {
      log.error('[groupsContract.setGroupViewPrefs] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Fehler beim Speichern.' },
      };
    }
  }),

  listMembers: s.route(groupsContract.listMembers, async (args) => {
    const { groupId } = args.params;
    try {
      const userId = getUserId(args.req);
      const { postgres, isSystem } = await getPostgresAndCheckMembership(groupId, userId, false);

      // Everyone is in the system group; its member list is never exposed.
      if (isSystem) {
        return { status: 200 as const, body: { success: true as const, members: [] } };
      }

      const members = (await postgres.query(
        `SELECT gm.user_id, gm.role, gm.joined_at, p.first_name, p.display_name, p.avatar_robot_id
           FROM group_memberships gm
           INNER JOIN profiles p ON p.id = gm.user_id
          WHERE gm.group_id = $1
          ORDER BY gm.joined_at ASC`,
        [groupId],
        { table: 'group_memberships' }
      )) as Array<{
        user_id: string;
        role: string;
        joined_at: string | Date | null;
        first_name: string | null;
        display_name: string | null;
        avatar_robot_id: number | null;
      }>;

      return {
        status: 200 as const,
        body: {
          success: true as const,
          members: (members || []).map((m) => ({
            user_id: m.user_id,
            role: m.role,
            joined_at: toIsoOrNull(m.joined_at),
            first_name: m.first_name ?? null,
            display_name: m.display_name ?? null,
            avatar_robot_id: m.avatar_robot_id ?? 1,
          })),
        },
      };
    } catch (error) {
      return groupErrorResponse('listMembers', 'Fehler beim Laden der Projektmitglieder.', error);
    }
  }),

  updateMemberRole: s.route(groupsContract.updateMemberRole, async (args) => {
    const { groupId, memberId } = args.params;
    const { role } = args.body;
    try {
      const userId = getUserId(args.req);
      if (String(memberId) === String(userId)) {
        return {
          status: 400 as const,
          body: { success: false as const, message: 'Du kannst deine eigene Rolle nicht ändern.' },
        };
      }

      const { postgres, isSystem } = await getPostgresAndCheckMembership(groupId, userId, true);
      if (isSystem) {
        return {
          status: 400 as const,
          body: { success: false as const, message: SYSTEM_GROUP_FORBIDDEN },
        };
      }

      const [group, targetMembership] = await Promise.all([
        postgres.queryOne(
          'SELECT created_by, name FROM groups WHERE id = $1 AND deleted_at IS NULL',
          [groupId],
          { table: 'groups' }
        ) as Promise<{ created_by: string; name: string } | null>,
        postgres.queryOne(
          'SELECT role FROM group_memberships WHERE group_id = $1 AND user_id = $2',
          [groupId, memberId],
          { table: 'group_memberships' }
        ) as Promise<{ role: string } | null>,
      ]);

      if (group && String(group.created_by) === String(memberId)) {
        return {
          status: 400 as const,
          body: {
            success: false as const,
            message: 'Die Rolle der Projektersteller*in kann nicht geändert werden.',
          },
        };
      }

      if (!targetMembership) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Mitglied nicht in diesem Projekt gefunden.' },
        };
      }

      await postgres.exec(
        'UPDATE group_memberships SET role = $1 WHERE group_id = $2 AND user_id = $3',
        [role, groupId, memberId]
      );

      void createNotification({
        userId: memberId,
        type: 'group_role_changed',
        title: 'Rolle geändert',
        body: `Du bist jetzt ${role === 'admin' ? 'Admin' : 'Mitglied'} in „${group?.name || 'deinem Projekt'}"`,
        actionUrl: `/gruppen/${groupId}`,
        metadata: { groupId, role },
        groupKey: `group:${groupId}`,
      }).catch(() => {});

      return {
        status: 200 as const,
        body: { success: true as const, message: 'Rolle erfolgreich aktualisiert.' },
      };
    } catch (error) {
      return groupErrorResponse('updateMemberRole', 'Fehler beim Aktualisieren der Rolle.', error);
    }
  }),

  setGroupArchived: s.route(groupsContract.setGroupArchived, async (args) => {
    try {
      const outcome = await setGroupArchived(
        args.params.groupId,
        getUserId(args.req),
        args.body.archived
      );
      if (outcome.status === 400) {
        return {
          status: 400 as const,
          body: { success: false as const, message: outcome.message },
        };
      }
      return { status: 200 as const, body: { success: true as const, message: outcome.message } };
    } catch (error) {
      return groupErrorResponse('setGroupArchived', 'Fehler beim Archivieren des Projekts.', error);
    }
  }),

  removeMember: s.route(groupsContract.removeMember, async (args) => {
    const { groupId, memberId } = args.params;
    try {
      const outcome = await removeGroupMember(groupId, getUserId(args.req), memberId);
      switch (outcome.status) {
        case 200:
          return {
            status: 200 as const,
            body: { success: true as const, message: outcome.message },
          };
        case 400:
          return {
            status: 400 as const,
            body: { success: false as const, message: outcome.message },
          };
        case 403:
          return {
            status: 403 as const,
            body: { success: false as const, message: outcome.message },
          };
        case 404:
          return {
            status: 404 as const,
            body: { success: false as const, message: outcome.message },
          };
      }
    } catch (error) {
      return groupErrorResponse('removeMember', 'Fehler beim Entfernen des Mitglieds.', error);
    }
  }),

  addLink: s.route(groupsContract.addLink, async (args) => {
    const { groupId } = args.params;
    const MAX_LINKS = 20;
    try {
      const userId = getUserId(args.req);
      const { postgres } = await getPostgresAndCheckMembership(groupId, userId, true);
      const body: GroupLinkBody = args.body;

      const group = (await postgres.queryOne(
        'SELECT links FROM groups WHERE id = $1 AND deleted_at IS NULL',
        [groupId],
        { table: 'groups' }
      )) as { links: StoredGroupLink[] | null } | null;

      const links = group?.links || [];
      if (links.length >= MAX_LINKS) {
        return {
          status: 400 as const,
          body: { success: false as const, message: `Maximal ${MAX_LINKS} Links pro Projekt.` },
        };
      }

      const newLink: StoredGroupLink = {
        id: crypto.randomUUID(),
        title: body.title.trim(),
        url: body.url.trim(),
        icon: body.icon,
        ...(body.description?.trim() ? { description: body.description.trim() } : {}),
      };
      links.push(newLink);

      await postgres.exec(
        'UPDATE groups SET links = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [JSON.stringify(links), groupId]
      );

      return { status: 200 as const, body: { success: true as const, link: newLink } };
    } catch (error) {
      return groupErrorResponse('addLink', 'Fehler beim Hinzufügen des Links.', error);
    }
  }),

  updateLink: s.route(groupsContract.updateLink, async (args) => {
    const { groupId, linkId } = args.params;
    try {
      const userId = getUserId(args.req);
      const { postgres } = await getPostgresAndCheckMembership(groupId, userId, true);
      const body: GroupLinkBody = args.body;

      const group = (await postgres.queryOne(
        'SELECT links FROM groups WHERE id = $1 AND deleted_at IS NULL',
        [groupId],
        { table: 'groups' }
      )) as { links: StoredGroupLink[] | null } | null;

      const links = group?.links || [];
      const idx = links.findIndex((l) => l.id === linkId);
      if (idx === -1) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Link nicht gefunden.' },
        };
      }

      links[idx] = {
        ...links[idx],
        title: body.title.trim(),
        url: body.url.trim(),
        icon: body.icon,
        ...(body.description?.trim() ? { description: body.description.trim() } : {}),
      };
      if (!body.description?.trim()) delete links[idx].description;

      await postgres.exec(
        'UPDATE groups SET links = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [JSON.stringify(links), groupId]
      );

      return { status: 200 as const, body: { success: true as const, link: links[idx] } };
    } catch (error) {
      return groupErrorResponse('updateLink', 'Fehler beim Aktualisieren des Links.', error);
    }
  }),

  deleteLink: s.route(groupsContract.deleteLink, async (args) => {
    const { groupId, linkId } = args.params;
    try {
      const userId = getUserId(args.req);
      const { postgres } = await getPostgresAndCheckMembership(groupId, userId, true);

      const group = (await postgres.queryOne(
        'SELECT links FROM groups WHERE id = $1 AND deleted_at IS NULL',
        [groupId],
        { table: 'groups' }
      )) as { links: StoredGroupLink[] | null } | null;

      const links = (group?.links || []).filter((l) => l.id !== linkId);

      await postgres.exec(
        'UPDATE groups SET links = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [JSON.stringify(links), groupId]
      );

      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      return groupErrorResponse('deleteLink', 'Fehler beim Löschen des Links.', error);
    }
  }),
};
