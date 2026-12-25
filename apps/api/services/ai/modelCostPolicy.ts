/**
 * DE-Bildkosten-Regel — die eine Stelle, die entscheidet, ob ein Konto auf
 * dieser Instanz die teuren Bildmodelle (BFL) nur auf ausdrückliche Wahl
 * bekommt.
 *
 * Plan: `docs/superpowers/plans/2026-12-15-de-modellkosten.md`. Die Regel hiess
 * „Modellkosten-Regel" und hielt auch Mistral Large 4 von DE-Konten fern; seit
 * dem 19.12.2026 gibt es Large 4 im Routing nicht mehr, übrig ist die
 * Bildwahl: DE-Konten ausserhalb der BGSt malen automatische Hintergründe und
 * Standardbilder mit FLUX.2 [klein] über Melious statt mit BFL
 * (`services/flux/referenceImages.ts`, `sceneBackground.ts`,
 * `imageModelPreference.ts`, `imageEditNode.ts`). Der Name der Dateien bleibt.
 *
 * Geltungsbereich (Reihenfolge ist load-bearing):
 *
 *   1. Die BGSt ist vor jeder Länderprüfung ausgenommen — eigenes Merkmal
 *      `modelCostExempt` in `@gruenerator/shared/instances`, exklusiv bei
 *      `bgst`, serverseitig über `CURRENT_INSTANCE` ausgewertet.
 *   2. Die Länderzuordnung kommt von den verknüpften Anmeldeanbietern
 *      (`PROVIDER_LOCALE` aus `config/providerLocale.ts`): Grünes Netz = DE,
 *      Grüne Österreich = AT, bei beiden Verknüpfungen gewinnt AT. Fehlt ein
 *      Anbietersignal, ist das gespeicherte Profilland der Ersatz. Ein Wechsel
 *      der Oberflächensprache darf ein bekanntes DE-Konto nicht freischalten —
 *      deshalb wird nie ein client-geliefertes Land, Host oder Rollenfeld
 *      ausgewertet.
 *   3. Land unbekannt ist eine eigene Kategorie und bleibt unbeschränkt.
 *
 * Dieses Modul ist bewusst REIN (keine DB, kein env, kein Redis): die
 * Entscheidungsfunktionen sind unit-testbar. Der DB-Teil (Konto → Anbieter →
 * Land) liegt in `modelCostPolicyResolver.ts`.
 *
 * Der Request-Kontext läuft über AsyncLocalStorage wie `utils/usageContext.ts`:
 * `runWithModelCostPolicy` legt die aufgelöste Policy synchron lesbar ab —
 * die Bildwahl ist synchron und darf keine DB fragen.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

import { isModelCostExempt, type InstanceId } from '@gruenerator/shared/instances';

import { PROVIDER_LOCALE } from '../../config/providerLocale.js';
/** Länderzuordnung eines Kontos. `unknown` ist eine eigene Kategorie. */
export type AccountCountry = 'DE' | 'AT' | 'unknown';

/**
 * Wandelt die verknüpften Anmeldeanbieter + das Profilland in ein Land um.
 *
 * Regeln (aus dem Plan, Reihenfolge fest):
 *   - Ein Anbieter mit Ländersignal in `PROVIDER_LOCALE` zählt. Hat ein Konto
 *     beide (Grünes Netz + Grüne Österreich), gewinnt AT.
 *   - Fehlt JEDES Anbietersignal, ist das gespeicherte Profilland der Ersatz
 *     (`de-DE` → DE, `de-AT` → AT).
 *   - Sonst `unknown`.
 */
export function resolveAccountCountry(
  providerIds: readonly string[],
  profileLocale: string | null | undefined
): AccountCountry {
  let sawAT = false;
  let sawDE = false;
  for (const providerId of providerIds) {
    const locale = PROVIDER_LOCALE[providerId];
    if (locale === 'de-AT') sawAT = true;
    else if (locale === 'de-DE') sawDE = true;
  }
  if (sawAT) return 'AT';
  if (sawDE) return 'DE';
  if (profileLocale === 'de-DE') return 'DE';
  if (profileLocale === 'de-AT') return 'AT';
  return 'unknown';
}

export interface ModelCostPolicy {
  instanceId: InstanceId;
  country: AccountCountry;
  /** Bekommen automatische Bildaufrufe FLUX.2 [klein] statt BFL? */
  restrictImageCost: boolean;
  userId: string | null;
}

/** Die gemeinsame, testbare Entscheidung aus Instanz und Kontozuordnung. */
export function modelCostPolicyFor(input: {
  instanceId: InstanceId;
  country: AccountCountry;
  userId?: string | null;
}): ModelCostPolicy {
  const restrictImageCost = input.country === 'DE' && !isModelCostExempt(input.instanceId);
  return {
    instanceId: input.instanceId,
    country: input.country,
    restrictImageCost,
    userId: input.userId ?? null,
  };
}

// ── Request-Kontext (AsyncLocalStorage, Muster wie utils/usageContext.ts) ──

/**
 * Lazy-Box: `req.user` steht erst nach `requireAuth`, aber der ALS-Kontext muss
 * VOR der Auth-Middleware aufgespannt werden (die Auth-Mounts sitzen pro Präfix
 * hinter den globalen `/api/*splat`-Middlewares). Die Box hält deshalb das `req`
 * und löst die Policy erst auf, wenn `resolveLazyModelCostPolicy` (aus
 * `modelCostPolicyResolver.ts`, im gewrappten `requireAuth`/`optionalAuth`
 * aufgerufen) das Konto kennt. Bis dahin liest `getModelCostPolicy` null —
 * unbeschränkt, was für öffentliche Routen ohne Konto stimmt.
 */
export interface ModelCostPolicyBox {
  lazy: true;
  req: {
    user?: { id?: string } | undefined;
    apiKey?: { userId?: string } | undefined;
  };
  policy?: ModelCostPolicy | undefined;
}

type StoreEntry = ModelCostPolicy | ModelCostPolicyBox;

const store = new AsyncLocalStorage<StoreEntry>();

export function runWithModelCostPolicy<T>(policy: ModelCostPolicy, fn: () => T): T {
  return store.run(policy, fn);
}

/** Spannt den Lazy-Kontext um einen Request auf (einmalig, früh in routes.ts). */
export function runWithLazyModelCostPolicy<T>(req: ModelCostPolicyBox['req'], fn: () => T): T {
  return store.run({ lazy: true, req }, fn);
}

/** Die Policy des aktuellen Requests/Jobs, null ausserhalb eines Kontexts. */
export function getModelCostPolicy(): ModelCostPolicy | null {
  const entry = store.getStore();
  if (!entry) return null;
  if ('lazy' in entry) return entry.policy ?? null;
  return entry;
}

/** Beschränkt der aktuelle Kontext die Bildkosten? Ausserhalb eines Kontexts nein. */
export function currentRestrictImageCost(): boolean {
  return getModelCostPolicy()?.restrictImageCost ?? false;
}

/**
 * Interne Lesehilfe für den Resolver: die Lazy-Box des aktuellen Kontexts.
 * @internal
 */
export function getLazyBox(): ModelCostPolicyBox | null {
  const entry = store.getStore();
  return entry && 'lazy' in entry ? entry : null;
}
