/**
 * Sammelt die Sherpa-ID der Personen, die sich über das Grüne Netz anmelden.
 *
 * Warum: Der Keycloak-Broker (Realm `gruenerator`) verknüpft eine Person über
 * den `sub` des Grünen Netzes. Der wechselt, sobald ein LDAP-Eintrag gelöscht
 * und aus Sherpa neu synchronisiert wird, und dann scheitert der Login mit
 * „Das Benutzerkonto existiert bereits" (`identityProviderAlreadyLinkedToCurrentUserMessage`).
 * Die Sherpa-ID ist dort die stabile Kennung; das Grüne Netz liefert sie seit
 * 10.12.2026 als Claim `uidnumber`.
 *
 * Der Plan (Stand 10.12.2026): ein Jahr lang sammeln, dann frühestens am
 * 10.12.2027 im Broker umstellen — Verknüpfungen mit bekannter Sherpa-ID auf
 * sie umschreiben, die übrigen trennen, und am Identity Provider den Mapper
 * `${CLAIM.uidnumber}` → `BROKER_ID` einschalten. Wie weit das Sammeln ist,
 * zeigt die Admin-Seite „Sherpa-ID" (`sherpaIdCoverage.ts`).
 *
 * Der Grünerator selbst hängt weiter am `sub` des Realms `gruenerator`, der
 * bleibt bei alldem gleich. Die Spalte dient der Umstellung und dem
 * Offboarding, nicht der Anmeldung.
 *
 * Damit der Claim hier ankommt, braucht es zwei Mapper in Keycloak (kein Code):
 * am Identity Provider `gruenes-netz` einen Attribute Importer `uidnumber` →
 * Attribut `sherpa_id` (Sync-Modus „force"), und am Client des Grünerators
 * einen User-Attribute-Mapper `sherpa_id` → Claim `uidnumber` mit „Add to ID
 * token". Better Auth liest nur das ID-Token, nie das Access-Token.
 */
import { eq } from 'drizzle-orm';
import { decodeJwt } from 'jose';

import * as schema from '../database/schema/index.js';
import { createLogger } from '../utils/logger.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

const log = createLogger('sherpaIdSync');

export const SHERPA_ID_PROVIDER = 'keycloak-gruenes-netz';
export const SHERPA_ID_CLAIM = 'uidnumber';

const SHERPA_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Liest die Sherpa-ID aus einem ID-Token. Ohne Signaturprüfung, weil das Token
 * aus `ba_accounts` bzw. dem Account-Hook kommt: Better Auth hat es beim
 * Code-Tausch gegen die JWKS des Realms geprüft. Ein Mehrfach-Attribut kommt
 * aus Keycloak als Liste — genau ein Wert ist eindeutig, mehrere sind es nicht.
 */
export function readSherpaId(idToken: string | null): string | null {
  if (idToken == null || idToken === '') return null;
  let claims: Record<string, unknown>;
  try {
    claims = decodeJwt(idToken);
  } catch {
    return null;
  }
  let raw = claims[SHERPA_ID_CLAIM];
  if (Array.isArray(raw)) raw = raw.length === 1 ? raw[0] : null;
  const value =
    typeof raw === 'number' && Number.isInteger(raw)
      ? String(raw)
      : typeof raw === 'string'
        ? raw.trim()
        : null;
  return value !== null && SHERPA_ID_PATTERN.test(value) ? value : null;
}

type Db = NodePgDatabase<typeof schema>;

/**
 * Schreibt die Sherpa-ID ins Profil, wenn der Login über das Grüne Netz kam und
 * das ID-Token sie trägt. Ein fehlender Claim löscht nichts. Best effort: ein
 * Fehler hier darf den Login nicht scheitern lassen.
 */
export async function syncSherpaIdFromAccount(
  db: Db,
  userId: string,
  providerId: string,
  idToken: string | null
): Promise<void> {
  if (providerId !== SHERPA_ID_PROVIDER) return;
  const sherpaId = readSherpaId(idToken);
  if (sherpaId === null) return;

  try {
    const rows = await db
      .select({ sherpaId: schema.profiles.sherpa_id })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, userId))
      .limit(1);
    const current = rows[0]?.sherpaId ?? null;
    if (current === sherpaId) return;

    await db
      .update(schema.profiles)
      .set({ sherpa_id: sherpaId })
      .where(eq(schema.profiles.id, userId));

    if (current === null) {
      log.info(`[Auth] sherpa-id collected user=${userId}`);
    } else {
      // Widerspricht der Annahme, auf der die Umstellung steht: eine Sherpa-ID
      // ändert sich nie. Laut, damit es vor dem Umschalten auffällt.
      log.warn(`[Auth] sherpa-id CHANGED user=${userId} — stabile Kennung ist es dann nicht`);
    }
  } catch (err) {
    log.warn(`[Auth] sherpa-id sync failed user=${userId}: ${(err as Error).message}`);
  }
}
