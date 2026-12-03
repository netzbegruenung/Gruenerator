import { useUserLandesverbaende } from '@gruenerator/chat';
import { getLandesverbandHubsByIds } from '@gruenerator/shared/agents';

import { CURRENT_INSTANCE } from '../../../config/instance';
import { useMyLandesverbandAdminScopes } from '../../landesverband-admin/hooks/useLandesverbandAdmin';

/**
 * Ob es den Reiter „Landesverband" gibt und wie er heißt.
 *
 * Zwei Wege hinein: eine Rolle, die einen Landesverband zuteilt (Landes-
 * geschäftsstelle, `landesverbandIdsForRoles`), oder eine ausdrückliche Zeile
 * in `landesverband_admins`. Der „alle Verbände"-Zugriff der Instanz-Admins
 * zählt nicht — sonst hätte jede Instanz-Admin einen Reiter für einen
 * beliebigen Verband.
 *
 * `available: null` heißt „noch unbekannt" (Profil oder Scopes laden noch);
 * der Dialog lässt einen direkt angesteuerten Reiter dann stehen.
 */
export function useLandesverbandTabAvailability(): {
  available: boolean | null;
  label: string | null;
} {
  const { lvIds } = useUserLandesverbaende();
  const { data: scopes } = useMyLandesverbandAdminScopes();
  const assigned = scopes?.filter((scope) => scope.assigned === true) ?? null;

  const viaRole = lvIds !== null && lvIds.length > 0;
  const viaAdmin = assigned !== null && assigned.length > 0;
  const available = viaRole || viaAdmin ? true : lvIds === null || assigned === null ? null : false;

  const hub = viaRole ? getLandesverbandHubsByIds(lvIds, CURRENT_INSTANCE)[0] : undefined;
  const label = hub?.name ?? assigned?.[0]?.name ?? null;
  return { available, label };
}
