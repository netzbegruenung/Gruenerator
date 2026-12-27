/** Was ein Friend-Lauf (und das Tagesbriefing) über eine Person wissen muss. */
import { type UserRole, mdbOfficeContext } from '@gruenerator/shared/roles';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { profileMayUseMeetings } from '../meetings/adminOnlyGate.js';

import type { BriefingLocale } from '../briefing/types.js';

export interface FriendProfile {
  firstName: string | null;
  locale: BriefingLocale;
  enabled: boolean;
  hasConsent: boolean;
  roles: UserRole[];
  /** Darf den Grünerator-Kalender nutzen (`profileMayUseMeetings`). */
  mayUseMeetings: boolean;
}

/** Der Vorname: `first_name`, sonst das erste Wort des Anzeigenamens. */
export function firstNameOf(firstName: string | null, displayName: string | null): string | null {
  const own = firstName?.trim();
  if (own) return own;
  const first = displayName?.trim().split(/\s+/)[0];
  return first || null;
}

export async function loadFriendProfile(userId: string): Promise<FriendProfile | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT first_name, display_name, locale, ai_consent_at, proactive_briefing_enabled, is_admin,
            email,
            user_defaults->'profile'->'roles' AS roles
     FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{
    first_name: string | null;
    display_name: string | null;
    locale: string | null;
    ai_consent_at: Date | string | null;
    proactive_briefing_enabled: boolean | null;
    is_admin: boolean | null;
    email: string | null;
    roles: unknown;
  }>;
  const row = rows[0];
  if (!row) return null;
  return {
    firstName: firstNameOf(row.first_name, row.display_name),
    locale: row.locale === 'de-AT' ? 'de-AT' : 'de-DE',
    enabled: row.proactive_briefing_enabled === true,
    hasConsent: row.ai_consent_at != null,
    roles: Array.isArray(row.roles) ? (row.roles as UserRole[]) : [],
    mayUseMeetings: profileMayUseMeetings({
      is_admin: row.is_admin ?? false,
      email: row.email ?? undefined,
    }),
  };
}

/** „Mitarbeiter*in MdB-Büro, Kreisverband Köln, Nordrhein-Westfalen" — oder null. */
export function roleContextLine(role: UserRole | undefined): string | null {
  if (!role?.rolle) return null;
  const parts = [role.rolle];
  if (role.gliederung) parts.push(role.gliederung);
  if (role.bundesland) parts.push(role.bundesland);
  const office = mdbOfficeContext(role);
  if (office) parts.push(office);
  return parts.join(', ');
}
