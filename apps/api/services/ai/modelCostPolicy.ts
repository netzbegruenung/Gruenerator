/**
 * DE-Modellkosten-Regel — die eine Stelle, die entscheidet, welches Konto auf
 * welcher Instanz welchen Modellzugriff hat.
 *
 * Plan: `docs/superpowers/plans/2026-12-15-de-modellkosten.md`.
 *
 * Ziel: Automatische Aufrufe von Mistral Large 4 für deutsche Accounts
 * AUSSERHALB der BGSt vermeiden. Gemma 4 ist dort der Standard; Large 4 gibt
 * nur die AUSDRÜCKLICH gewählte Lane `gruenerator-ultra` frei.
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
 * Entscheidungsfunktionen sind unit-testbar, und `autoPolicy.ts`/`lanes.ts` dürfen
 * sie importieren, ohne ihre eigene Testbarkeit zu verlieren. Der DB-Teil
 * (Konto → Anbieter → Land) liegt in `modelCostPolicyResolver.ts`.
 *
 * Der Request-Kontext läuft über AsyncLocalStorage wie `utils/usageContext.ts`:
 * `runWithModelCostPolicy` legt die aufgelöste Policy synchron lesbar ab —
 * `getModel` ist synchron und darf keine DB fragen.
 *
 * Der Pre-Send-Guard (`assertModelTargetAllowed`) sitzt in beiden `getModel`-Türen
 * und wirft kontrolliert, wenn für ein beschränktes Konto doch ein Large-4-Ziel
 * angesteuert würde. Damit ist "null Large-4-Aufrufe ohne Ultra-Freigabe" keine
 * Absprache, sondern eine hart kodierte Eigenschaft.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

import { PROVIDER_LOCALE } from '../../config/providerLocale.js';
import { isModelCostExempt, type InstanceId } from '@gruenerator/shared/instances';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('modelCostPolicy');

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

/** Ist dieses Anbieter/Modell-Paar Mistral Large 4? */
export function isLarge4Target(provider: string, model: string | null | undefined): boolean {
  return provider === 'mistral' && /^mistral-large(-4)?\b/.test(model ?? '');
}

export interface ModelCostPolicy {
  instanceId: InstanceId;
  country: AccountCountry;
  /** Dürfen automatische Aufrufe Large 4 gehen? Nein = nur explizites Ultra. */
  restrictLarge4: boolean;
  /**
   * Ist die AUSDRÜCKLICHE Wahl `gruenerator-ultra` für DIESEN Request bestätigt?
   * Kommt aus dem additiven Vertragsfeld `modelSelectionSource` ('user'); alte
   * Clients senden es nicht, ihr automatisch mitgesendetes Ultra greift
   * damit für DE nicht.
   */
  ultraExplicit: boolean;
  userId: string | null;
}

/**
 * Die gemeinsame, testbare Entscheidung. Eingaben: Instanz, Kontozuordnung,
 * ursprüngliche Modellwahl, Zweck — Instanz + Land kommen hier an, die
 * ursprüngliche Modellwahl wertet `resolveModel` aus, weil sie die ID vor
 * automatischen Ersetzungen kennen muss.
 */
export function modelCostPolicyFor(input: {
  instanceId: InstanceId;
  country: AccountCountry;
  ultraExplicit?: boolean;
  userId?: string | null;
}): ModelCostPolicy {
  const restrictLarge4 = input.country === 'DE' && !isModelCostExempt(input.instanceId);
  return {
    instanceId: input.instanceId,
    country: input.country,
    restrictLarge4,
    ultraExplicit: input.ultraExplicit ?? false,
    userId: input.userId ?? null,
  };
}

/**
 * Darf für diese Policy Large 4 angesteuert werden? Nur die ausdrücklich gewählte
 * ID `gruenerator-ultra` (vor automatischen Ersetzungen erfasst) mit bestätigter
 * Nutzerwahl gibt Large 4 frei — alles andere (auto, fehlende Auswahl,
 * Agentenvorgaben, Rezepte, alte Aliase, Verlaufs-IDs, interne Wechsel) nicht.
 */
export function large4Allowed(
  policy: ModelCostPolicy | null,
  originalModelId: string | null | undefined
): boolean {
  if (!policy?.restrictLarge4) return true;
  return originalModelId === 'gruenerator-ultra' && policy.ultraExplicit;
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
export function runWithLazyModelCostPolicy<T>(
  req: ModelCostPolicyBox['req'],
  fn: () => T
): T {
  return store.run({ lazy: true, req }, fn);
}

/** Die Policy des aktuellen Requests/Jobs, null ausserhalb eines Kontexts. */
export function getModelCostPolicy(): ModelCostPolicy | null {
  const entry = store.getStore();
  if (!entry) return null;
  if ('lazy' in entry) return entry.policy ?? null;
  return entry;
}

/** Beschränkt der aktuelle Kontext Large 4? Ausserhalb eines Kontexts nein. */
export function currentRestrictLarge4(): boolean {
  return getModelCostPolicy()?.restrictLarge4 ?? false;
}

/** Markiert die aktuelle Auswahl als ausdrückliche Nutzerwahl (Vertragsfeld). */
export function markUltraExplicit(explicit: boolean): void {
  const entry = store.getStore();
  if (!entry) return;
  if ('lazy' in entry) {
    if (entry.policy) entry.policy = { ...entry.policy, ultraExplicit: explicit };
    return;
  }
  store.enterWith({ ...entry, ultraExplicit: explicit });
}

/**
 * Interne Lesehilfe für den Resolver: die Lazy-Box des aktuellen Kontexts.
 * @internal
 */
export function getLazyBox(): ModelCostPolicyBox | null {
  const entry = store.getStore();
  return entry && 'lazy' in entry ? entry : null;
}

// ── Pre-Send-Guard ──

/** Kontrollierter Abbruch: ein Large-4-Ziel ohne Ultra-Freigabe im DE-Kontext. */
export class ModelCostPolicyError extends Error {
  constructor(provider: string, model: string, policy: ModelCostPolicy) {
    super(
      `Modellkosten-Regel: ${provider}/${model} darf für Land=${policy.country} auf Instanz ` +
        `"${policy.instanceId}" ohne ausdrückliche Ultra-Wahl nicht angesteuert werden`
    );
    this.name = 'ModelCostPolicyError';
  }
}

let blockedLarge4Calls = 0;

/** Zähler der verhinderten Large-4-Aufrufe (Alarm + Tests). */
export function takeBlockedLarge4Count(): number {
  const n = blockedLarge4Calls;
  blockedLarge4Calls = 0;
  return n;
}

/**
 * Prüft unmittelbar vor dem Versand das tatsächliche Zielmodell. Wirft bei
 * Verstoss (kontrollierter Abbruch) und zählt hoch — jeder automatische
 * Large-4-Aufruf für DE ausserhalb der BGSt alarmiert damit im Log.
 *
 * Ausgenommen ist die ausdrücklich gewählte Ultra-Antwort samt ihrer
 * Werkzeugschritte (`ultraExplicit` aus dem Vertragsfeld); unabhängige
 * Nebenaufgaben erreichen diesen Guard über `targetFor`/Lane-Remap ohnehin
 * nicht mit Large 4, weil die dort hart umgebogen werden.
 */
export function assertModelTargetAllowed(
  provider: string,
  model: string | null | undefined
): void {
  const policy = getModelCostPolicy();
  if (!policy?.restrictLarge4) return;
  if (!isLarge4Target(provider, model)) return;
  if (policy.ultraExplicit) return;
  blockedLarge4Calls += 1;
  log.error(
    `[ModelCostPolicy] ALARM: Large-4-Ziel ${provider}/${model} für DE-Konto user=${policy.userId} ` +
      `auf Instanz "${policy.instanceId}" blockiert (ultraExplicit=${policy.ultraExplicit})`
  );
  throw new ModelCostPolicyError(provider, model ?? '', policy);
}

/**
 * Filtert Large-4-Stufen aus einer Lane-Kette, wenn der Kontext beschränkt ist.
 * Bei Ausfall zunächst die verfügbaren Gemma-Varianten — keine kostenpflichtige
 * Hochstufung.
 */
export function filterLarge4Stages<T extends { provider: string; model: string }>(
  stages: readonly T[]
): T[] {
  if (!currentRestrictLarge4()) return [...stages];
  return stages.filter((s) => !isLarge4Target(s.provider, s.model));
}

/**
 * Darf ein anbieter-only Kettenglied (dessen Modell `getDefaultModel(provider)`
 * heisst) im aktuellen Kontext laufen? `mistral` fällt bei Beschränkung heraus,
 * weil sein Provider-Default `mistral-large-4` ist — sind alle Gemma-Varianten
 * ausgefallen, gibt es einen verständlichen Fehler statt einer stillen
 * Hochstufung.
 */
export function providerAllowedInChain(provider: string): boolean {
  if (!currentRestrictLarge4()) return true;
  return provider !== 'mistral';
}
