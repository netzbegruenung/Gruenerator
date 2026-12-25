/**
 * Ein Konto hart löschen — die eine Tür für die Selbstlöschung
 * (`userProfileContractRouter.deleteAccount`) und das Offboarding aus dem
 * Grünen Netz (`GrueneratorOffboarding`). Vorher löschte das Offboarding nur
 * das Profil: Dokument-Vektoren in Qdrant und das Konto im Keycloak-Realm
 * `gruenerator` blieben liegen.
 *
 * Reihenfolge: erst die Keycloak-Subjekte lesen (das Profil kaskadiert auf
 * `ba_accounts`), dann Qdrant und Keycloak best-effort, zuletzt das Profil.
 * Scheitert das Profil, wirft die Funktion.
 */
import { and, eq, like } from 'drizzle-orm';

import { ba_accounts } from '../../database/schema/auth.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { KeycloakApiClient } from '../../utils/keycloak/index.js';
import { createLogger } from '../../utils/logger.js';
import { getQdrantDocumentService } from '../document-services/DocumentSearchService/index.js';

import { getProfileService } from './ProfileService.js';

const log = createLogger('deleteUserAccount');

const KEYCLOAK_SUBJECT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Keycloak user ids to delete with the account: the subjects Better Auth
 * recorded for the user's own Keycloak logins (`ba_accounts.account_id` of the
 * `keycloak-*` rows). Not the `keycloak_id` profile column — a profile field
 * says nothing reliable about which Keycloak user the person owns, and this id
 * ends up in a Keycloak admin DELETE. Anything that is not a UUID is skipped.
 */
async function findKeycloakSubjects(userId: string): Promise<string[]> {
  const rows = await getDrizzleInstance()
    .select({ accountId: ba_accounts.account_id })
    .from(ba_accounts)
    .where(and(eq(ba_accounts.user_id, userId), like(ba_accounts.provider_id, 'keycloak-%')));
  const subjects = new Set<string>();
  for (const { accountId } of rows) {
    if (KEYCLOAK_SUBJECT_RE.test(accountId)) subjects.add(accountId);
    else log.warn('Skipping Keycloak account with a non-UUID subject');
  }
  return [...subjects];
}

export async function deleteUserAccount(userId: string): Promise<void> {
  // Read before anything is deleted: the profile delete cascades to
  // `ba_accounts`, and a failed lookup should leave the account intact.
  const keycloakIds = await findKeycloakSubjects(userId);

  try {
    await getQdrantDocumentService().deleteUserDocuments(userId);
  } catch (error) {
    log.warn(`Deleting Qdrant vectors of ${userId} failed:`, (error as Error).message);
  }

  if (keycloakIds.length === 0) {
    log.warn(`No Keycloak account found for ${userId}, skipping Keycloak`);
  }
  for (const keycloakId of keycloakIds) {
    try {
      await new KeycloakApiClient().deleteUser(keycloakId);
    } catch (error) {
      log.error(`Deleting Keycloak user ${keycloakId} failed, continuing:`, error);
    }
  }

  await getProfileService().deleteProfile(userId);
}
