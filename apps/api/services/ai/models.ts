/**
 * Die Modelle, auf die das Routing zeigt — Anbieter UND Modellname als ein Wert.
 *
 * Gemma 4 steht in `gemmaHosts.ts` (dort entscheidet sich auch, welcher Host
 * Primär ist), alles andere hier. Routing-Code — Lanes, Zwischenstufen,
 * Ausweichketten, Modellwähler, Auto-Policy — nennt ein Modell über diese
 * Konstanten, nie als String; `models.vitest.ts` hält das fest. Bis 12/2026
 * stand `'mistral-large-4'` in sechs Dateien, und jeder Modellwechsel musste
 * sie alle finden.
 *
 * Nicht hierher gehören Eigenschaftstabellen, die nach dem Modellnamen
 * geschlüsselt sind (Energie, Output-Limits, Vision, Denk-Flags): sie
 * beschreiben ein Modell, sie wählen keins.
 */

import { PANDA_FALLBACK_MODEL, PANDA_LANE_MODEL } from './textModelPolicy.js';

import type { ProviderName } from './providers.js';

/** Ein konkretes Ziel: welcher Anbieter, welches Modell. */
export interface ModelRef {
  readonly provider: ProviderName;
  readonly model: string;
}

/**
 * Mistral Large 4 — seit 12.10.2026 anstelle von Medium 3.5 (`mistral-medium-2604`).
 *
 * Fenster gemessen 22.10.2026: `GET /v1/models` meldet `max_context_length:
 * 1048576`, 1,35M Tokens kommen als sauberer 400 zurück („Prompt 1350024 >
 * 1048576 maximum context length"), und ein Nadeltest mit 861.094
 * Eingabe-Tokens fand die Nadel (erstes Token nach 111 s). Nutzbar ist das nur,
 * weil die Stream-Fristen das Einlesen mitrechnen
 * (routes/chat/services/prefillAllowance.ts) — ohne das riss die 20-s-Frist
 * schon ab ~100k Tokens.
 */
export const MISTRAL_LARGE_4 = {
  provider: 'mistral',
  model: 'mistral-large-4',
  contextWindow: 1_048_576,
} as const;

/**
 * Mistral 5 bei Mistral selbst (EU). Flash bedient seit 18.12.2026 „Ultra",
 * Nano „Speed". Fenster laut `/v1/models` (`max_context_length`), nicht mit
 * einem langen Prompt nachgemessen. Loop-Messung 17.12.2026
 * (evals/models/results-2026-12-17.md): Flash 9/10 grün bei 10,9 s Median,
 * Nano 8/10 bei 6,7 s; die Antwortqualität ist dort nicht bewertet.
 */
export const MISTRAL_5_FLASH = {
  provider: 'mistral',
  model: 'mistral-5-flash',
  contextWindow: 1_048_576,
} as const;
export const MISTRAL_5_NANO = {
  provider: 'mistral',
  model: 'mistral-5-nano',
  contextWindow: 1_048_576,
} as const;

/** Mistral Small bei Mistral selbst, kein Reasoning-Modell. */
export const MISTRAL_SMALL = { provider: 'mistral', model: 'mistral-small-latest' } as const;

/**
 * Mistral Small 3.2 bei Cortecs — gemessen am 29.08.2026 gegen den lebenden
 * Endpunkt, 3 Läufe, `max_tokens: 16`: HTTP 200, `content: 'ja'`,
 * 338/404/463 ms, Upstream `ovh`. Auch das Ziel, auf das der stillgelegte
 * Verdigado-Alias `verdigado-pro` umgebogen wird (litellmRetired.ts).
 */
export const CORTECS_MISTRAL_SMALL_32 = {
  provider: 'cortecs',
  model: 'mistral-small-3.2-24b-instruct-2506',
} as const;

/** GreenPTs Standardmodell (Mistral Medium 3.5), überschreibbar per `GREENPT_DEFAULT_MODEL`. */
export const GREENPT_MISTRAL_MEDIUM = {
  provider: 'greenpt',
  model: 'mistral-medium-3.5-128b',
} as const;

/**
 * GreenPTs `gemma4` — denkt immer, kein Flag schaltet es ab, und welche
 * Gewichte es trägt, ist unbelegt (Doc-Block bei GEMMA_4_GREENPT in
 * routes/chat/agents/providers.ts). Von keiner Kette genommen.
 */
export const GREENPT_GEMMA = { provider: 'greenpt', model: 'gemma4' } as const;

/**
 * „Panda": DeepSeek v4.1 Flash auf Melious, die einzige Lane mit einem
 * chinesischen Modell (Ausnahme in textModelPolicy.ts).
 *
 * Fenster: die API lehnt erst über 1.000.000 Tokens ab (gemessen 22.10.2026),
 * eingetragen ist der grösste GEMESSENE Zug: 884.661 Eingabe-Tokens, Nadel
 * gefunden, erstes Token nach 52,9 s. Der Abstand ist gewollt — Melious'
 * Gateway trennte bei früheren Messungen nach 60 s Schweigen, und das Einlesen
 * von 1M läge genau dort.
 */
export const PANDA = {
  provider: 'melious',
  model: PANDA_LANE_MODEL,
  contextWindow: 880_000,
} as const;

/**
 * GLM-5.3 auf Melious, der Ausweich von „Panda". Nadelprobe 19.11.2026:
 * 513.156 Tokens angenommen und gefunden, 101,5 s Einlesen. Melious nennt 1M;
 * darüber ist nichts gemessen.
 */
export const PANDA_FALLBACK = {
  provider: 'melious',
  model: PANDA_FALLBACK_MODEL,
  contextWindow: 513_000,
} as const;

/**
 * Aleph Alphas Bienenelfe 1 bei Hetzner AI Inference (DE) — der neue offizielle
 * Name von Kolibri 1. `Aleph-Alpha/Kolibri-1` steht weiter im Katalog und zeigt
 * auf dieselben Gewichte (`s3://models/kolibri-1-nvfp4`); die Antwort nennt sich
 * noch „Kolibri 1" (19.12.2026). Fenster laut `max_context_length` 262.144, nicht
 * nachgemessen. Keine Bilder („is not a multimodal model"). Denkt ungefragt;
 * abgeschaltet wird das am Draht (`getHetznerProvider`).
 */
export const HETZNER_BIENENELFE = {
  provider: 'hetzner',
  model: 'Aleph-Alpha/Bienenelfe-1',
  contextWindow: 262_144,
} as const;
