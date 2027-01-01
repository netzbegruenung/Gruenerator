/**
 * DB-Teil der DE-Modellkosten-Regel: löst ein Konto serverseitig in seine
 * Länderzuordnung auf (verknüpfte Anmeldeanbieter aus `ba_accounts`, Profilland
 * als Fallback) und baut die `ModelCostPolicy` für die aktuelle Instanz.
 *
 * Getrennt von `modelCostPolicy.ts`, damit der reine Kern keine Datenbank-,
 * Redis- oder env-Importe zieht (siehe dort). Aufgerufen wird das hier von der
 * Express-Middleware (`routes.ts`) und von den Workern, die eine Aufgabe für
 * einen User ausführen (`runWithUserModelCostPolicy`) — bei gemeinsam genutzten
 * Workern gibt der Job die Ursprungsinstanz mit, nie der Client.
 */

import { inArray } from 'drizzle-orm';

import { CURRENT_INSTANCE } from '../../config/instance.js';
import { ba_accounts } from '../../database/schema/auth.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { runWithUsageContext, type UsageFeature } from '../../utils/usageContext.js';
import { getUserLocale, LOCALE_UNSET } from '../localization/localeCache.js';
import { createLogger } from '../../utils/logger.js';

import {
  getLazyBox,
  modelCostPolicyFor,
  resolveAccountCountry,
  runWithModelCostPolicy,
  type ModelCostPolicy,
} from './modelCostPolicy.js';

import type { InstanceId } from '@gruenerator/shared/instances';

const log = createLogger('modelCostPolicy');

/**
 * Löst die Policy für einen User auf: verknüpfte Anmeldeanbieter aus
 * `ba_accounts`, Profilland als Fallback (nur wenn kein Anbieter ein Land
 * nennt), Instanz aus `CURRENT_INSTANCE`. Bei DB-Fehler landet das Konto in
 * `unknown` (unbeschränkt) — ein Ausfall der Profil-Abfrage darf keine Anfragen
 * abschiessen, wohl aber loggt er laut.
 */
export async function resolveModelCostPolicyForUser(
  userId: string | null,
  instanceId: InstanceId = CURRENT_INSTANCE
): Promise<ModelCostPolicy> {
  if (!userId) {
    return modelCostPolicyFor({ instanceId, country: 'unknown', userId: null });
  }
  try {
    const db = getDrizzleInstance();
    const rows = await db
      .select({ providerId: ba_accounts.provider_id })
      .from(ba_accounts)
      .where(inArray(ba_accounts.user_id, [userId]));
    const localeLookup = await getUserLocale(userId);
    const profileLocale =
      localeLookup === LOCALE_UNSET || localeLookup === null ? null : localeLookup;
    const country = resolveAccountCountry(
      rows.map((r) => r.providerId),
      profileLocale
    );
    return modelCostPolicyFor({ instanceId, country, userId });
  } catch (err) {
    log.warn(
      `[ModelCostPolicy] Länderauflösung für user=${userId} fehlgeschlagen — Konto bleibt unbeschränkt (unknown): ${(err as Error).message}`
    );
    return modelCostPolicyFor({ instanceId, country: 'unknown', userId });
  }
}

/**
 * Löst die Policy auf und führt `fn` im ALS-Kontext aus — die eine Tür für
 * HTTP-Routen und Worker. `instanceId` ist für gemeinsam genutzte Worker da,
 * die die Ursprungsinstanz aus dem Job mitgeben.
 */
export function runWithUserModelCostPolicy<T>(
  userId: string | null,
  fn: () => T | Promise<T>,
  instanceId: InstanceId = CURRENT_INSTANCE
): Promise<T> {
  return resolveModelCostPolicyForUser(userId, instanceId).then((policy) =>
    runWithModelCostPolicy(policy, fn)
  );
}

/**
 * Worker-Tür: Verbrauchs- UND Modellkosten-Kontext für einen Hintergrundlauf
 * (geplante Aufgaben, Warteschlangen) aufspannen. Die Instanz kommt vom Worker
 * selbst (`CURRENT_INSTANCE`), das Land vom Konto des Besitzers — nie aus einem
 * client-gelieferten Feld.
 */
export function runWorkerWithUserContexts<T>(
  userId: string,
  feature: UsageFeature,
  fn: () => T | Promise<T>
): Promise<T> {
  return runWithUserModelCostPolicy(userId, () =>
    runWithUsageContext({ req: { user: { id: userId } }, feature }, fn)
  );
}

/**
 * Löst die Lazy-Box des aktuellen Requests auf, sobald `requireAuth`/`optionalAuth`
 * das Konto gesetzt hat (`req.user.id`, sonst `req.apiKey.userId`). Wird im
 * gewrappten Auth-Middleware in `routes.ts` vor jedem Route-Handler gerufen;
 * das Ergebnis landet in der Box, damit der synchrone `getModel`-Pfad es sieht.
 * Außerhalb eines Lazy-Kontexts (Worker) ist das ein No-op.
 */
export async function resolveLazyModelCostPolicy(
  instanceId: InstanceId = CURRENT_INSTANCE
): Promise<ModelCostPolicy | null> {
  const box = getLazyBox();
  if (!box) return null;
  if (box.policy) return box.policy;
  const userId = box.req.user?.id ?? box.req.apiKey?.userId ?? null;
  const policy = await resolveModelCostPolicyForUser(userId, instanceId);
  box.policy = policy;
  return policy;
}
