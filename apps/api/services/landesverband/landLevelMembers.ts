/**
 * Wer in der LV-Verwaltung als Nutzer*in eines Landesverbands zählt: nur
 * Personen mit einer Rolle auf der Ebene „Land“ (Landesgeschäftsstelle,
 * Landtagsfraktion, MdL-Büro; in AT Landesorganisation, Landtagsklub,
 * LT-Büro) in genau diesem Land.
 *
 * Bewusst NICHT `profiles.landesverband_id`: das ist die Mitgliedschaft für
 * Marktplatz und LV-weite Freigaben, abgeleitet aus der ersten Rolle mit
 * Bundesland — also auch Kreis- und Ortsverband. In der Verwaltung hat diese
 * Liste verwirrt, weil sie jede Kreisrolle des Landes mitzählte.
 */
import { slugifyName } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

const LAND_EBENE = 'land';

interface ProfileRole {
  ebene?: unknown;
  bundesland?: unknown;
}

/** Hat die Person eine Rolle auf Landesebene in diesem Landesverband? */
export function hasLandLevelRoleIn(roles: unknown, landesverbandId: string): boolean {
  if (!Array.isArray(roles)) return false;
  return roles.some((role: ProfileRole | null) => {
    if (role?.ebene !== LAND_EBENE || typeof role.bundesland !== 'string') return false;
    return slugifyName(role.bundesland) === landesverbandId;
  });
}

interface LandLevelCandidateRow {
  id: string;
  display_name: string | null;
  email: string | null;
  created_at: string | null;
  email_verified: boolean;
  roles: unknown;
}

export type LandLevelMember = Omit<LandLevelCandidateRow, 'roles'>;

/** Neueste zuerst. Vorfilter in SQL auf die Ebene, das Land über `slugifyName` wie bei der Ableitung. */
export async function listLandLevelMembers(landesverbandId: string): Promise<LandLevelMember[]> {
  const rows = await getPostgresInstance().query<LandLevelCandidateRow>(
    `SELECT p.id, p.display_name, p.email, p.created_at,
            COALESCE(split_part(p.email, '@', 2) = ANY(l.email_domains), false) AS email_verified,
            p.user_defaults->'profile'->'roles' AS roles
       FROM profiles p
       JOIN landesverbaende l ON l.id = $1
      WHERE p.user_defaults->'profile'->'roles' @> '[{"ebene":"land"}]'::jsonb
      ORDER BY p.created_at DESC NULLS LAST`,
    [landesverbandId]
  );
  return rows
    .filter((row) => hasLandLevelRoleIn(row.roles, landesverbandId))
    .map(({ roles: _roles, ...member }) => member);
}
