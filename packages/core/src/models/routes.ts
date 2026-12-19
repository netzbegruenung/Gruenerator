/**
 * Die benannten Routen „Ultra", „Balanced", „Speed", „Eco", „Panda" und „Test"
 * — die eine Stelle, die sagt, welches Modell sie fahren und wer einspringt.
 *
 * Reine Daten (`coreModelsPure.vitest.ts` in apps/api hält das fest): Katalog,
 * Modellwähler, `AI_LANES`, Zwischenstufen, Loop-Ketten und Geschwister lesen
 * von hier. Ein Modellwechsel einer Stufe ist EINE Zeile — `model`/`provider`
 * der Route — plus der alte Wert in `formerModels` derselben Route. Gesundheit,
 * `getModel`, Schlüssel, die China-Sperre und das Synth-Veto bleiben in
 * apps/api; sie sind Verhalten, keine Daten.
 *
 * Bis 18.12.2026 notierte jeder schnelle Aufrufer Gemma 4 `:speed` selbst
 * (Stufe `standard`, Sharepic-Entwurf, Briefing, Friends, Bundestag-Lesen,
 * KI-Schnitt), jeder sparsame Gemma 4 `:eco`, und der Ausweich hing davon ab,
 * über welche Tür der Aufruf kam. Jetzt zeigt jeder dieser Aufrufer auf eine
 * Route hier; die Tabellen (`AI_LANES`, `INTERMEDIATE_LANES`, `AVAILABLE_MODELS`)
 * und `AiCall.pinned` lesen Primär UND Kette von hier.
 *
 * Jede Stufe ein anderer Vertragspartner (Regel 1 in intermediateLanes.ts).
 */

import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_ECO,
  GEMMA_31B_ON_MELIOUS_SPEED,
  GEMMA_31B_PRIMARY,
} from './gemmaHosts.js';
import {
  HETZNER_BIENENELFE,
  MISTRAL_5_FLASH,
  MISTRAL_5_NANO,
  MISTRAL_SMALL,
  PANDA,
  PANDA_FALLBACK,
  type ModelRef,
} from './specs.js';

import type { ProviderName } from './providers.js';

/** Ein gespeichertes Paar; `provider` ist ein String, weil F0-Werte wie `regolo` vorkommen. */
export interface StoredModelRef {
  readonly provider: string;
  readonly model: string;
}

export interface ModelRoute {
  readonly provider: ProviderName;
  readonly model: string;
  /** Was der Endpunkt des Primärs annimmt (gemessen, siehe die Konstanten). */
  readonly contextWindow: number;
  /** Wer übernimmt, wenn der Primär fehlschlägt — der Reihe nach. */
  readonly fallback: readonly ModelRef[];
  /**
   * Wer im Einzeldurchlauf einspringt, wenn der Primär vor dem ersten Token
   * scheitert (der Stream ist einstufig). Fehlt es, ist es `fallback[0]`.
   */
  readonly streamFallback?: ModelRef;
  /**
   * Frühere Primärmodelle dieser Stufe, so wie sie in gespeicherten Agents
   * stehen (F0: `user_agents.model` + `provider`). Beim Modellwechsel wandert
   * der alte Primär hierher, sonst findet der Agent-Editor die Stufe nicht
   * mehr (`tierIdForStoredModel`).
   */
  readonly formerModels: readonly StoredModelRef[];
}

/**
 * „Ultra": Mistral 5 Flash, dahinter Gemma 4 `:balanced` (Melious) und dieselben
 * Gewichte bei Cortecs — drei Vertragspartner. Der Wähler-Eintrag
 * `gruenerator-ultra` fährt den Primär und weicht im Stream auf die erste
 * Stufe aus; die Zwischenstufe `compute`, die präzise Lane der Auto-Policy
 * und der Deep-Research-Lead lesen die ganze Kette. Seit 19.12.2026 bedient
 * die Route auch, was vorher Mistral Large 4 trug.
 */
export const ULTRA_ROUTE: ModelRoute = {
  provider: MISTRAL_5_FLASH.provider,
  model: MISTRAL_5_FLASH.model,
  contextWindow: MISTRAL_5_FLASH.contextWindow,
  formerModels: [
    // Mistral Large 4 bis 18.12.2026, Mistral Medium 3.5 davor; `-latest` ist
    // der Schema-Standard neuer Agents (userAgents.ts).
    { provider: 'mistral', model: 'mistral-large-4' },
    { provider: 'mistral', model: 'mistral-medium-2604' },
    { provider: 'mistral', model: 'mistral-large-latest' },
  ],
  fallback: [
    { provider: GEMMA_31B_PRIMARY.provider, model: GEMMA_31B_PRIMARY.model },
    { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model },
  ],
};

/**
 * „Balanced": Gemma 4 31B auf dem Primär-Host (Melious `:balanced`, siehe
 * `gemmaHosts.ts`), dahinter dieselben Gewichte auf `:speed` (anderer
 * Upstream), bei Cortecs und als letzte Stufe Mistral 5 Nano — eine andere
 * Modellfamilie, falls Gemma als Ganzes ausfällt. Bedient die Sharepic-Lanes.
 */
export const BALANCED_ROUTE: ModelRoute = {
  provider: GEMMA_31B_PRIMARY.provider,
  model: GEMMA_31B_PRIMARY.model,
  contextWindow: GEMMA_31B_PRIMARY.contextWindow,
  // Der Einzeldurchlauf weicht auf den ANDEREN Host aus (anderer Vertragspartner,
  // dieselben Gewichte), nicht auf `:speed` desselben Kontos.
  streamFallback: { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model },
  formerModels: [
    // Der Katalog führte „Mittel" bis 19.12.2026 als Cortecs-Gemma (die API
    // bediente es da schon über Melious); davor Regolo und die Verdigado-Namen.
    { provider: 'cortecs', model: 'gemma-4-31b-it' },
    { provider: 'regolo', model: 'gemma4-31b' },
    { provider: 'litellm', model: 'verdigado-think' },
    { provider: 'litellm', model: 'gemma' },
  ],
  fallback: [
    { provider: GEMMA_31B_ON_MELIOUS_SPEED.provider, model: GEMMA_31B_ON_MELIOUS_SPEED.model },
    { provider: GEMMA_31B_ON_CORTECS.provider, model: GEMMA_31B_ON_CORTECS.model },
    { provider: MISTRAL_5_NANO.provider, model: MISTRAL_5_NANO.model },
  ],
};

/**
 * „Speed": Mistral 5 Nano, dahinter Gemma 4 `:speed` (Melious) und dieselben
 * Gewichte bei Cortecs.
 *
 * Nano denkt immer mindestens `low` (`none` lehnt Mistral ab, siehe
 * `MISTRAL_LOWEST_REASONING`). Gemessen am 18.12.2026 mit einem Ja/Nein-
 * Auswahl-Prompt, je 8 Läufe: Nano Median 461 ms (max 730, ~50 Denk-Tokens),
 * Gemma `:speed` 849 ms (max 970). Die Sperren der Stufe `standard` halten
 * damit trotz Denken.
 */
export const SPEED_ROUTE: ModelRoute = {
  provider: MISTRAL_5_NANO.provider,
  model: MISTRAL_5_NANO.model,
  contextWindow: MISTRAL_5_NANO.contextWindow,
  formerModels: [],
  fallback: [
    { provider: GEMMA_31B_ON_MELIOUS_SPEED.provider, model: GEMMA_31B_ON_MELIOUS_SPEED.model },
    { provider: GEMMA_31B_ON_CORTECS.provider, model: GEMMA_31B_ON_CORTECS.model },
  ],
};

/**
 * „Eco": Gemma 4 `:eco` (Melious, an berget/SE vermittelt), dahinter dieselben
 * Gewichte bei Cortecs und Mistral Small als dritter Vertragspartner (kein
 * Denkmodell, taugt für kleine Ausgabebudgets).
 */
export const ECO_ROUTE: ModelRoute = {
  provider: 'melious',
  model: GEMMA_31B_ON_MELIOUS_ECO,
  contextWindow: GEMMA_31B_ON_MELIOUS.contextWindow,
  formerModels: [
    { provider: 'cortecs', model: 'mistral-small-3.2-24b-instruct-2506' },
    { provider: 'litellm', model: 'verdigado-pro' },
    { provider: 'litellm', model: 'gpt-oss:120b' },
    { provider: 'regolo', model: 'gpt-oss-120b' },
  ],
  fallback: [
    { provider: GEMMA_31B_ON_CORTECS.provider, model: GEMMA_31B_ON_CORTECS.model },
    { provider: MISTRAL_SMALL.provider, model: MISTRAL_SMALL.model },
  ],
};

/**
 * „Panda": DeepSeek v4.1 Flash auf Melious, dahinter im Loop GLM-5.3 und
 * Gemma 4 `:speed`. Im Einzeldurchlauf springt Ultra ein (anderer
 * Vertragspartner, und der Wähler zeigt dieselbe Familie der Stufen).
 * Die China-Sperre und ihre Ausnahme (`PANDA_LANE_MODEL`) bleiben Policy in
 * apps/api (`textModelPolicy.ts`).
 */
export const PANDA_ROUTE: ModelRoute = {
  provider: PANDA.provider,
  model: PANDA.model,
  contextWindow: PANDA.contextWindow,
  streamFallback: { provider: MISTRAL_5_FLASH.provider, model: MISTRAL_5_FLASH.model },
  formerModels: [],
  fallback: [
    { provider: PANDA_FALLBACK.provider, model: PANDA_FALLBACK.model },
    { provider: GEMMA_31B_ON_MELIOUS_SPEED.provider, model: GEMMA_31B_ON_MELIOUS_SPEED.model },
  ],
};

/**
 * „Test": die Testroute für neue Modelle (nur Admins und Dev-Bypass). Das
 * Modell dahinter wechselt mit dem Test, die Kennung bleibt. Im Loop folgt auf
 * den Primär Gemma `:speed` wie hinter jeder Lane ohne eigene Kette; im
 * Einzeldurchlauf springt Gemma `:balanced` ein, damit ein Ausfall als Ausweich
 * im Log steht und nicht als Fehler.
 */
export const TEST_ROUTE: ModelRoute = {
  provider: HETZNER_BIENENELFE.provider,
  model: HETZNER_BIENENELFE.model,
  contextWindow: HETZNER_BIENENELFE.contextWindow,
  streamFallback: { provider: GEMMA_31B_PRIMARY.provider, model: GEMMA_31B_PRIMARY.model },
  formerModels: [],
  fallback: [
    { provider: GEMMA_31B_ON_MELIOUS_SPEED.provider, model: GEMMA_31B_ON_MELIOUS_SPEED.model },
  ],
};

/**
 * Stufen-Kennung → Route. Die Kennungen sind F1 (Registry-IDs, stehen in
 * gespeicherten Einstellungen und ausgelieferten Clients); der Katalog
 * (`MODEL_OPTIONS`) und der Modellwähler der API lesen ihr Modell von hier.
 */
export const TIER_ROUTES = {
  'gruenerator-small': ECO_ROUTE,
  'gruenerator-medium': BALANCED_ROUTE,
  'gruenerator-ultra': ULTRA_ROUTE,
  'gruenerator-speed': SPEED_ROUTE,
  'gruenerator-panda': PANDA_ROUTE,
  'gruenerator-test': TEST_ROUTE,
} as const satisfies Record<string, ModelRoute>;

export type TierRouteId = keyof typeof TIER_ROUTES;

/** Wohin ein gespeichertes {model, provider}-Paar gehört: Primär oder früherer Primär. */
export function tierIdForStoredModel(model: string, provider: string): TierRouteId | null {
  for (const [id, route] of Object.entries(TIER_ROUTES) as [TierRouteId, ModelRoute][]) {
    if (route.model === model && route.provider === provider) return id;
    if (route.formerModels.some((f) => f.model === model && f.provider === provider)) return id;
  }
  return null;
}

/** Die Route, deren Primär dieses Paar ist (Loop-Ketten, Geschwister). */
export function routeForPrimary(provider: string, model: string): ModelRoute | null {
  for (const route of Object.values(TIER_ROUTES) as ModelRoute[]) {
    if (route.provider === provider && route.model === model) return route;
  }
  return null;
}
