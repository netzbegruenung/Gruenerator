/**
 * Die benannten Routen „Ultra", „Balanced", „Speed" und „Eco" — die eine
 * Stelle, die sagt, welches Modell sie fahren und wer einspringt.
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
  GEMMA_31B_ON_MELIOUS_ECO,
  GEMMA_31B_ON_MELIOUS_SPEED,
  GEMMA_31B_PRIMARY,
} from './gemmaHosts.js';
import { MISTRAL_5_FLASH, MISTRAL_5_NANO, MISTRAL_SMALL, type ModelRef } from './models.js';

import type { ProviderName } from './providers.js';

export interface ModelRoute {
  readonly provider: ProviderName;
  readonly model: string;
  /** Wer übernimmt, wenn der Primär fehlschlägt — der Reihe nach. */
  readonly fallback: readonly ModelRef[];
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
  fallback: [
    { provider: GEMMA_31B_PRIMARY.provider, model: GEMMA_31B_PRIMARY.model },
    { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model },
  ],
};

/**
 * „Balanced": Gemma 4 31B auf dem Primär-Host (Melious `:balanced`, siehe
 * `gemmaHosts.ts`), dahinter dieselben Gewichte auf `:speed` (anderer
 * Upstream), bei Cortecs und als letzte Stufe Mistral 5 Nano — eine andere
 * Modellfamilie, falls Gemma als Ganzes ausfällt. Bedient die Stufe „Mittel“
 * im Modellwähler.
 */
export const BALANCED_ROUTE: ModelRoute = {
  provider: GEMMA_31B_PRIMARY.provider,
  model: GEMMA_31B_PRIMARY.model,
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
  fallback: [
    { provider: GEMMA_31B_ON_CORTECS.provider, model: GEMMA_31B_ON_CORTECS.model },
    { provider: MISTRAL_SMALL.provider, model: MISTRAL_SMALL.model },
  ],
};
