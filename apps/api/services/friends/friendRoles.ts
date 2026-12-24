/**
 * Was der Social-Media-Friend aus den Rollen der Person ableitet, solange sie
 * in seinen Einstellungen nichts anderes wählt: den Landesverband, dessen Posts
 * er liest, und wofür sie postet („Ratsfraktion Hennef"). Die Einstellungen
 * zeigen dieselben Werte als Vorschläge.
 *
 * Bewusst jede Rolle mit Bundesland, nicht nur die berechtigenden des
 * LV-Notebooks (`landesverbandIdsForRoles`): hier geht es nur darum, welche
 * öffentlichen Posts der Friend liest — und Niedersachsen oder Rheinland-Pfalz
 * haben Posts, aber kein Notebook.
 */
import {
  FRIEND_LANDESVERBAND_LABELS,
  type FriendLandesverband,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { type UserRole } from '@gruenerator/shared/roles';

type RoleInput = Pick<UserRole, 'ebene' | 'rolle' | 'bundesland' | 'gliederung' | 'abgeordnete'>;

const CODE_BY_LABEL = new Map(
  (Object.entries(FRIEND_LANDESVERBAND_LABELS) as Array<[FriendLandesverband, string]>)
    .filter(([code]) => code !== 'none')
    .map(([code, label]) => [label, code])
);

/** Der Landesverband der ersten Rolle mit deutschem Bundesland. */
export function landesverbandFromRoles(roles: readonly RoleInput[]): FriendLandesverband | null {
  for (const role of roles) {
    const code = role.bundesland ? CODE_BY_LABEL.get(role.bundesland) : undefined;
    if (code) return code;
  }
  return null;
}

/** Eine Rolle als „wofür sie postet"; null, wenn sie keinen Ort oder Namen trägt. */
function postsForRole(role: RoleInput): string | null {
  const g = role.gliederung?.trim();
  const rolle = role.rolle;
  if (role.abgeordnete?.trim() && /Büro|Abgeordnetenbüro/.test(rolle)) {
    return `Büro ${role.abgeordnete.trim()}`;
  }
  switch (role.ebene) {
    case 'ortsverband':
      if (!g) return null;
      return /Ratsfraktion|Ratsmitglied/.test(rolle) ? `Ratsfraktion ${g}` : `Ortsverband ${g}`;
    case 'kreisverband':
      if (!g) return null;
      return /Kreistagsfraktion|Ratsmitglied/.test(rolle)
        ? `Kreistagsfraktion ${g}`
        : `Kreisverband ${g}`;
    case 'gemeinde':
      return g ? `Grüne ${g}` : null;
    case 'bezirk':
      return g ? `Grüne Bezirk ${g}` : null;
    case 'gruene-jugend':
      return g ? `Grüne Jugend ${g}` : null;
    case 'land':
      if (!role.bundesland) return null;
      return /Landtag/.test(rolle)
        ? `Landtagsfraktion ${role.bundesland}`
        : `Landesverband ${role.bundesland}`;
    default:
      return null;
  }
}

/** Alle Vorschläge, ohne Doppel, in der Reihenfolge der Rollen. */
export function postsForFromRoles(roles: readonly RoleInput[]): string[] {
  return [...new Set(roles.map(postsForRole).filter((v): v is string => v !== null))];
}

export type FriendRoleSuggestions = SocialFriendSettingsResponse['suggestions'];

export function suggestionsFromRoles(roles: readonly RoleInput[]): FriendRoleSuggestions {
  return { landesverband: landesverbandFromRoles(roles), postsFor: postsForFromRoles(roles) };
}

/** Der Landesverband, den ein Lauf liest: gewählt, abgewählt (`none`) oder aus den Rollen. */
export function effectiveLandesverband(
  chosen: FriendLandesverband | null,
  roles: readonly RoleInput[]
): { name: string; codes: string[] } | null {
  const code = chosen ?? landesverbandFromRoles(roles);
  if (!code || code === 'none') return null;
  // Fraktionskonten tragen `<LV>-F` (Roster in `config/landesverbaendeSocialAccounts.ts`).
  return { name: FRIEND_LANDESVERBAND_LABELS[code], codes: [code, `${code}-F`] };
}
