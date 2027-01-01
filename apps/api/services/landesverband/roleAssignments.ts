import { type AssignLvRole, type LvPeople, lvRoleKeySchema } from '@gruenerator/contracts';
import {
  AT_BUNDESLAENDER,
  DE_BUNDESLAENDER,
  AT_ROLLEN,
  DE_ROLLEN,
  roleBausteinKey,
  type UserRole,
} from '@gruenerator/shared/roles';
import { slugifyName } from '@gruenerator/shared/utils';
import { type PoolClient } from 'pg';

import { type LandesverbandRoleAssignment } from '../../database/schema/landesverbaende.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { ensureProjectFor, landesverbandProjectSeed } from '../groups/landesverbandProjects.js';

import { findLandesverbandSlug } from './LandesverbandDerivationService.js';

export class AssignmentError extends Error {
  constructor(
    readonly userMessage: string,
    readonly status: 404 | 409 = 409
  ) {
    super(userMessage);
  }
}

// The editable LV display name is not the canonical Bundesland in profile roles.
function roleOptions(id: string) {
  const at = AT_BUNDESLAENDER.find((bl) => slugifyName(bl.label) === id);
  const bundesland = (at ?? DE_BUNDESLAENDER.find((bl) => slugifyName(bl.label) === id))?.label;
  if (!bundesland) throw new AssignmentError('Landesverband nicht gefunden.', 404);
  const options = ((at ? AT_ROLLEN : DE_ROLLEN).land ?? []).map((label) => ({
    label,
    key: lvRoleKeySchema.parse(roleBausteinKey('land', label)),
  }));
  return { bundesland, options };
}

export async function listPeople(id: string, userId?: string): Promise<LvPeople> {
  const { bundesland, options } = roleOptions(id);
  const db = getPostgresInstance();
  const context = await db.queryOne<{
    primary_id: string | null;
    available: boolean;
    member: boolean;
  }>(
    `
    SELECT p.landesverband_id AS primary_id,
      (g.deleted_at IS NULL AND g.archived_at IS NULL) AS available,
      COALESCE(m.is_active AND g.deleted_at IS NULL,false) AS member
    FROM landesverbaende l LEFT JOIN profiles p ON p.id=$2
    LEFT JOIN groups g ON g.auto_landesverband=l.id
    LEFT JOIN group_memberships m ON m.group_id=g.id AND m.user_id=p.id WHERE l.id=$1`,
    [id, userId ?? null]
  );
  if (!context) throw new AssignmentError('Landesverband nicht gefunden.', 404);
  const people = await db.query<LvPeople['people'][number]>(
    `
    SELECT p.id AS "userId", p.display_name AS "displayName", p.email,
      entries.role->>'rolle' AS role, a.id AS "assignmentId",
      COALESCE(actor.display_name, actor.email) AS "assignedBy",
      to_json(a.assigned_at) AS "assignedAt", COALESCE(a.created_role,false) AS "createdRole",
      COALESCE(m.is_active,false) AS "projectMember"
    FROM profiles p CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p.user_defaults #> '{profile,roles}')='array'
        THEN p.user_defaults #> '{profile,roles}' ELSE '[]' END) AS entries(role)
    LEFT JOIN landesverband_role_assignments a ON a.user_id=p.id
      AND a.landesverband_id=$1 AND a.id::text=entries.role->>'lvAssignmentId'
    LEFT JOIN profiles actor ON actor.id=a.assigned_by
    LEFT JOIN groups g ON g.auto_landesverband=$1 AND g.deleted_at IS NULL
    LEFT JOIN group_memberships m ON m.group_id=g.id AND m.user_id=p.id
    WHERE entries.role->>'ebene'='land' AND entries.role->>'bundesland'=$2 AND entries.role->>'rolle' IS NOT NULL
      AND ($3::uuid IS NULL OR p.id=$3)
    ORDER BY p.display_name,p.email,entries.role->>'rolle'`,
    [id, bundesland, userId ?? null]
  );
  return {
    options,
    primaryId: context.primary_id,
    selectedUserInProject: context.member,
    projectAvailable: context.available && Boolean(landesverbandProjectSeed(id)),
    people,
  };
}

async function lockRoles(client: PoolClient, userId: string) {
  const row = (
    await client.query<{ roles: UserRole[] | null }>(
      `SELECT user_defaults #> '{profile,roles}' AS roles FROM profiles WHERE id=$1 FOR UPDATE`,
      [userId]
    )
  ).rows[0];
  if (!row) throw new AssignmentError('Person nicht gefunden.', 404);
  if (row.roles != null && !Array.isArray(row.roles))
    throw new AssignmentError('Das Rollenprofil ist ungültig.');
  return row.roles ?? [];
}

async function saveRoles(client: PoolClient, userId: string, roles: UserRole[]) {
  const primary = findLandesverbandSlug(roles);
  await client.query(
    `UPDATE profiles SET user_defaults = COALESCE(user_defaults,'{}') ||
    jsonb_build_object('profile', COALESCE(user_defaults->'profile','{}') || jsonb_build_object('roles',$2::jsonb)),
    landesverband_id=CASE WHEN $3::text IS NULL OR EXISTS (SELECT 1 FROM landesverbaende WHERE id=$3)
      THEN $3 ELSE landesverband_id END WHERE id=$1`,
    [userId, JSON.stringify(roles), primary]
  );
}

async function addMember(client: PoolClient, id: string, userId: string) {
  const seed = landesverbandProjectSeed(id);
  const groupId = seed && (await ensureProjectFor(client, seed));
  if (!groupId) throw new AssignmentError('Für diesen Landesverband ist kein Projekt verfügbar.');
  const project = await client.query(
    'SELECT 1 FROM groups WHERE id = $1 AND deleted_at IS NULL AND archived_at IS NULL',
    [groupId]
  );
  if (!project.rowCount) throw new AssignmentError('Das Projekt ist archiviert.');
  await client.query(
    `INSERT INTO group_memberships (group_id,user_id,role) VALUES ($1,$2,'member')
    ON CONFLICT (group_id,user_id) DO NOTHING`,
    [groupId, userId]
  );
  const active = await client.query(
    'SELECT 1 FROM group_memberships WHERE group_id=$1 AND user_id=$2 AND is_active',
    [groupId, userId]
  );
  if (!active.rowCount)
    throw new AssignmentError(
      'Die frühere Projektmitgliedschaft ist inaktiv. Bitte ohne Projekt zuweisen und separat einladen.'
    );
}

export async function assignRole(id: string, input: AssignLvRole, actor: string) {
  const { bundesland, options } = roleOptions(id);
  const option = options.find((o) => o.key === input.role);
  if (!option) throw new AssignmentError('Die Rolle passt nicht zu diesem Landesverband.');
  await getPostgresInstance().transaction(async (client) => {
    const roles = await lockRoles(client, input.userId);
    const existing = roles.find(
      (r) => r?.ebene === 'land' && r.bundesland === bundesland && r.rolle === option.label
    );
    const result = await client.query<Pick<LandesverbandRoleAssignment, 'id'>>(
      `
      INSERT INTO landesverband_role_assignments (landesverband_id,user_id,role_key,role_label,bundesland,created_role,assigned_by)
      SELECT id,$2,$3,$4,$5,$6,$7 FROM landesverbaende WHERE id=$1
      ON CONFLICT (user_id,landesverband_id,role_key) DO NOTHING RETURNING id`,
      [id, input.userId, input.role, option.label, bundesland, !existing, actor]
    );
    if (!result.rowCount && !existing?.lvAssignmentId)
      throw new AssignmentError('Zuweisung nicht möglich. Bitte lade die Seite neu.');
    if (existing && result.rows[0]) existing.lvAssignmentId = result.rows[0].id;
    const role = existing ?? {
      ebene: 'land',
      rolle: option.label,
      bundesland,
      lvAssignmentId: result.rows[0]!.id,
    };
    if (input.makePrimary) {
      if (existing) roles.splice(roles.indexOf(existing), 1);
      roles.unshift(role);
    } else if (!existing) roles.push(role);
    if (input.addToProject) await addMember(client, id, input.userId);
    await saveRoles(client, input.userId, roles);
  });
}

export async function revokeRole(id: string, assignmentId: string) {
  await getPostgresInstance().transaction(async (client) => {
    const params = [id, assignmentId];
    const row = (
      await client.query<Pick<LandesverbandRoleAssignment, 'user_id' | 'created_role'>>(
        'SELECT user_id,created_role FROM landesverband_role_assignments WHERE landesverband_id=$1 AND id=$2',
        params
      )
    ).rows[0];
    if (!row) throw new AssignmentError('Zuweisung nicht gefunden.', 404);
    const roles = await lockRoles(client, row.user_id);
    await client.query(
      'DELETE FROM landesverband_role_assignments WHERE landesverband_id=$1 AND id=$2',
      params
    );
    const remaining = roles.filter((role) => {
      if (role?.lvAssignmentId !== assignmentId) return true;
      if (row.created_role) return false;
      delete role.lvAssignmentId;
      return true;
    });
    await saveRoles(client, row.user_id, remaining);
  });
}
