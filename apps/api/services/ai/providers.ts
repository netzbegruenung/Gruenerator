/**
 * Unified AI Provider Configuration
 * Centralizes all AI provider management using Vercel AI SDK
 *
 * This module provides a single source of truth for:
 * - Provider instantiation (Mistral, Cortecs, Melious, …)
 * - Model selection based on provider
 * - Provider availability checking
 */

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { withUsageTracking } from '../usage/usageModelMiddleware.js';

import { withFallbackChain } from './fallbackModel.js';
import { withGemmaChannelFilter } from './gemmaChannelFilter.js';
import {
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_ECO,
} from './gemmaHosts.js';
import { intermediateLane } from './intermediateLanes.js';
import { RETIRED_LITELLM_DEFAULT, retireLiteLLM } from './litellmRetired.js';
import { assertModelTargetAllowed, currentRestrictLarge4 } from './modelCostPolicy.js';
import { demoteSlow } from './modelHealth.js';
import { GREENPT_MISTRAL_MEDIUM, HETZNER_BIENENELFE } from './models.js';
import { pickHealthyTarget } from './modelSiblings.js';
import {
  getGreenPTProvider,
  getMistralChatModel,
  getCortecsProvider,
  getHetznerProvider,
  getMeliousProvider,
  isProviderConfigured,
} from './providerInstances.js';
import { SPEED_ROUTE } from './tierRoutes.js';
import { withWireSafeToolCallIds } from './toolCallIds.js';

import type { IntermediateLaneId, LaneTarget } from './intermediateLanes.js';
import type { RouteOptions } from './providerInstances.js';
import type { LanguageModel } from 'ai';

/**
 * Provider name types.
 *
 * `cortecs` ist ein ROUTER: er vermittelt Modelle an Unterauftragnehmer
 * weiter, gemessen u. a. an Scaleway (Header `x-cortecs-provider`). Scaleway
 * selbst ist seit 01.10.2026 kein direkter Anbieter mehr.
 *
 * When adding a provider, note that most switches below carry a `default`
 * branch, so the compiler will NOT find the sites for you. The exhaustive ones
 * (`Record<ProviderName, …>` in services/ai/execution/execute.ts and
 * services/ai/modelDiscovery.ts) will; the rest are listed in the PR that
 * introduced this member.
 */
const log = createLogger('aiProviders');

export const PROVIDER_NAMES = [
  'mistral',
  'litellm',
  'melious',
  'greenpt',
  'cortecs',
  'hetzner',
] as const;

/**
 * Abgeleitet von `PROVIDER_NAMES`, damit sich die Anbietermenge nie zweimal
 * pflegen lässt: `ToolHandler.formatToolsForProvider` (Issue #3044) gateet
 * auf genau diesem Array. Bis zum 28.08.2026 führte ToolHandler eine eigene
 * Liste `['litellm', 'mistral']`, und genau diese Zweitliste stufte
 * greenpt/cortecs als "Unknown provider" ab und ließ
 * Claude-shaped Tools unverändert durch.
 */
export type ProviderName = (typeof PROVIDER_NAMES)[number];

// Default models per provider
const PROVIDER_DEFAULTS = {
  // Die Route Speed (Mistral 5 Nano); bis 19.12.2026 Mistral Large 4.
  mistral: SPEED_ROUTE.model,
  // Stillgelegt: jede litellm-Anfrage geht an Cortecs, siehe ./litellmRetired.ts.
  // Der Eintrag bleibt, weil `getDefaultModel` ein `ProviderName` bedienen muss,
  // den gespeicherte Agenten-Konfigurationen weiterhin nennen dürfen (F0).
  litellm: RETIRED_LITELLM_DEFAULT.model,
  melious: env.MELIOUS_DEFAULT_MODEL ?? GEMMA_31B_ON_MELIOUS.model,
  greenpt: env.GREENPT_DEFAULT_MODEL ?? GREENPT_MISTRAL_MEDIUM.model,
  // Das DICHTE Gemma 4 31B, nicht die MoE-Variante `gemma-4-26b-a4b-it`: die
  // ist über Cortecs seit dem 21.08.2026 unbedienbar. Benannt statt geerbt —
  // Cortecs vermittelt einen ganzen Katalog, ein unbenannter Default hier wäre
  // eine Wette darauf, welches Modell er gerade vorne führt.
  cortecs: GEMMA_31B_ON_CORTECS.model,
  hetzner: HETZNER_BIENENELFE.model,
} as const;

/**
 * A language model for one of the intermediate stages.
 *
 * The lane is REQUIRED — the old parameterless `getIntermediateModel()` is what
 * put a thread title and `computeNode` on the same model, and a default value
 * here would rebuild exactly that. Which stage a caller belongs to is a
 * decision, not a fallback; `services/ai/intermediateLanes.ts` holds the table
 * and the measurements behind it.
 */
/**
 * Die Ziele einer Stufe, in der Reihenfolge, in der sie wirklich gefragt werden.
 *
 * Getrennt von `getIntermediateModel`, weil hier die ganze Entscheidung liegt
 * und sie sonst nur über gebaute Modelle prüfbar wäre — siehe die Wächter in
 * `__tests__/intermediateFallback.vitest.ts`.
 *
 * ── Warum diese Tür ihre Zäh-Behandlung selbst macht ──
 *
 * `getModel` fragt im Kopf `pickHealthyTarget` und ersetzt ein als zäh
 * vermerktes Paar STILL. Diese Ersetzung kennt die Kette nicht: sie zieht ihr
 * Ziel aus `MODEL_SIBLINGS`, sonst aus `FALLBACK_CHAIN`
 * (cortecs → melious → mistral). Für einen Aufrufer mit EINEM Ziel ist das
 * richtig; für einen, der bereits eine Kette deklariert hat, bricht es genau
 * die zwei Eigenschaften, die diese Kette zusichert:
 *
 * 1. **Die Kette klappt auf einen Anbieter zusammen.** `heavy` und `pruefung`
 *    führen `cortecs/gemma-4-31b-it` vor dem Melious-Gemma — und die beiden
 *    sind einander als Geschwister eingetragen (gemmaHosts.ts). Ein zäher
 *    Cortecs macht aus Glied 1 genau Glied 2: zwei „verschiedene
 *    Vertragspartner" werden zu zwei Aufrufen an dasselbe Konto.
 * 2. **Ein fremdes Modell rutscht in die kleinen Stufen.** Die
 *    Small-3.2-Paare stehen in KEINER Geschwister-Zeile, fallen also auf
 *    `FALLBACK_CHAIN` — und deren erstes Glied antwortet auf dem EIGENEN
 *    Default seines Anbieters, heute `cortecs/gemma-4-31b-it`. Das ist weder
 *    das Modell, das die Stufe gemessen und gewählt hat, noch ein neuer
 *    Vertragspartner: Cortecs steht bereits als Glied 2 in der Kette, sie
 *    klappt also auch hier zusammen.
 *
 *    Bis zum 29.08.2026 war dieses erste Glied `litellm/verdigado-pro` —
 *    ein Denkmodell, das bei `maxOutputTokens` 8–200 leer antwortet (0 von 90
 *    Läufen brauchbar). Diese Falle ist mit der Stilllegung von LiteLLM weg
 *    (./litellmRetired.ts, Issue #3064); der Grund für das Veto ist es nicht,
 *    er hat nur das Gesicht gewechselt. Wer `FALLBACK_CHAIN` wieder anfasst,
 *    verschiebt damit auch, was hier ohne Veto hereinkäme.
 *
 * Dass die Ausweich-Logik in ein Verbots-Modell führen kann, ist im Repo
 * belegt und nicht neu: `modelSiblings.vitest.ts` hält den Weg als Verhalten
 * fest, samt des Vorfalls vom 19.08.2026. Behoben wurde er dort, wo er auch
 * hier hingehört — mit einem Veto des Aufrufers.
 *
 * ── Was stattdessen passiert ──
 *
 * Ein zähes Ziel wird nicht ERSETZT, sondern ans Ende der eigenen Kette
 * geschoben. Das ist die schwächere und die richtigere Bewegung: die Kette hat
 * ihre Alternativen bereits deklariert, gemessen und begründet — sie braucht
 * keine von aussen. Kein Ziel geht verloren (ein zähes Modell antwortet
 * langsam, nicht falsch), kein fremdes kommt hinzu, und die Reihenfolge bleibt
 * eine Aussage dieser Datei statt eine der Geschwister-Tabelle.
 *
 * Für ZÄH statt AUSFALL gibt es ausserdem den `hedge`, der parallel schaltet
 * (siehe `runStep` in routes/chat/services/agentPipeline.ts). Diese Kette
 * rückt nur bei Fehlschlag weiter.
 */
export function resolveIntermediateChain(lane: IntermediateLaneId): LaneTarget[] {
  const config = intermediateLane(lane);
  const declared: LaneTarget[] = [
    { provider: config.provider, model: config.model },
    ...config.fallback,
  ];

  // Unkonfigurierte Anbieter fallen VOR dem Bauen heraus, nicht beim Aufruf:
  // ein Client ohne Schlüssel scheitert sonst erst im Netz und kostet die
  // Zeitüberschreitung, bevor die Kette weiterrückt. Bleibt nichts übrig, geht
  // der deklarierte Primär trotzdem raus — sein Fehler ist die ehrlichere
  // Auskunft als ein stiller Ausfall an dieser Stelle.
  const configured = declared.filter((t) => isProviderConfigured(t.provider));
  const candidates = configured.length > 0 ? configured : declared.slice(0, 1);

  return demoteSlow(candidates);
}

export function getIntermediateModel(lane: IntermediateLaneId): LanguageModel {
  const chain = resolveIntermediateChain(lane);

  // Das Veto: `getModel` fragt `pickHealthyTarget` selbst, und ohne diese Zeile
  // könnte es die oben getroffene Reihenfolge wieder umschreiben — mit einem
  // Ziel, das in dieser Kette nichts zu suchen hat. Die Zäh-Behandlung ist
  // hier bereits erledigt, siehe `resolveIntermediateChain`.
  const models = chain.map((t) => getModel(t.provider, t.model, { acceptTarget: () => false }));

  return withFallbackChain(models[0], models.slice(1), `intermediate:${lane}`);
}

// Provider clients are constructed in ONE place — see ./providerInstances.ts
// for why (two copies drifted in base-URL handling, failure modes and, most
// consequentially, `fetch` wrappers). Re-exported here so the many existing
// importers of this module keep working.
export {
  LITELLM_DEFAULT_BASE_URL,
  MELIOUS_BASE_URL,
  GREENPT_BASE_URL,
  MISTRAL_API_URL,
  isProviderConfigured,
  logProviderAvailability,
} from './providerInstances.js';

/**
 * Das Modell, mit dem der Monitor im Hintergrund schreibt: Gemma 4 über Melious
 * `:eco` — nicht zeitkritisch, also der sparsame Upstream —, ohne Denken (`meliousFetch` setzt `reasoning_effort:
 * 'none'`) — fünf der neun Monitor-Aufrufe haben eine Ausgabedecke von
 * 1.500–2.000 Tokens, ein denkendes Modell gäbe dort leeren Text zurück.
 *
 * Lief bis 19.08.2026 auf litellm/verdigado-pro (ein Inferenz-Slot, den der
 * Hintergrundlauf den Chat-Lanes wegnahm), danach bis 19.11.2026 auf
 * `greenpt/mistral-small-3.2-24b`. GreenPT antwortete an dem Tag auf kurze
 * Aufrufe im Median erst nach 8,4 s (intermediateLanes.ts) und riss bei
 * `doc_generation` 3 von 3 Mal das 60-s-Budget (#5842); seitdem gibt es keine
 * Text-Lane mehr, die fest auf GreenPT liegt.
 */
export function getMonitorModel(): LanguageModel {
  if (isProviderConfigured('melious')) return getModel('melious', GEMMA_31B_ON_MELIOUS_ECO);
  // DE-Modellkosten-Regel: `getModel('mistral')` heisst mistral-large-4 — im
  // beschränkten Kontext wäre das ein teurer Hintergrundaufruf; der Guard in
  // getModel würde kontrolliert abbrechen, hier die saubere Umgehung.
  if (currentRestrictLarge4() && isProviderConfigured('cortecs')) {
    return getModel('cortecs', GEMMA_31B_ON_CORTECS.model);
  }
  return getModel('mistral');
}

/**
 * Get a language model instance for the specified provider and model.
 * The returned model is wrapped so its token usage is attributed to the
 * current request's user (no-op outside an authenticated request).
 */
export function getModel(
  provider: ProviderName | string,
  modelId?: string,
  options: RouteOptions = {}
): LanguageModel {
  // Stillgelegte Ziele werden umgebogen, BEVOR irgendetwas anderes sie ansieht:
  // sonst vermerkte `modelSiblings` die Zähigkeit eines Hosts, den wir gar nicht
  // mehr anrufen, und `withUsageTracking` schriebe den Verbrauch auf ihn.
  const live = retireLiteLLM(provider, modelId);

  // Das TATSÄCHLICHE Zielmodell vollständig auflösen — auch wenn der Aufrufer
  // nur den Provider nennt (`getModel('mistral')`): der Provider-Default ist
  // `mistral-5-nano`, und der Guard unten muss ihn sehen, nicht eine leere ID.
  const requestedModel = live.model || modelId || getDefaultModel(live.provider);

  // Ein zäh vermerktes Paar wird übersprungen statt abgewartet — siehe
  // services/ai/modelSiblings.ts. Ohne Vermerk ändert sich hier nichts.
  const healthy = pickHealthyTarget(live.provider, requestedModel, options.acceptTarget);
  const picked = healthy ?? { provider: live.provider, model: requestedModel };
  // Vor dem Guard: er muss das Ziel sehen, das wirklich angerufen wird.
  const lane = options.substituteMissingKey ? substituteMissingKey(picked) : picked;

  // Pre-Send-Guard der DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md):
  // unmittelbar vor dem Versand das aufgelöste Zielmodell prüfen. Für DE
  // ausserhalb der BGSt ohne ausdrückliche Ultra-Wahl darf kein Aufruf an
  // Large 4 gehen — kontrollierter Abbruch + Alarm-Log + Zähler.
  assertModelTargetAllowed(lane.provider, lane.model);

  // Werkzeug-Aufruf-IDs werden erst hier leitungsfähig gemacht — siehe
  // ./toolCallIds.ts. Beide `getModel`-Türen tun das; wer eine dritte baut,
  // muss es mitbauen, sonst kippt der erste wiederabgespielte Aufruf die
  // Anfrage mit einem 400 des Mistral-Validators.
  // Die Chat-Tür baut ganze Ketten im Voraus. Ein Ziel ohne Schlüssel scheitert
  // dort erst beim Aufruf, wie es das Mistral-SDK ohnehin tut: die Kette nimmt
  // das als Ablehnung und geht zur nächsten Stufe, statt beim Bau zu werfen.
  if (
    options.substituteMissingKey &&
    lane.provider !== 'mistral' &&
    !isProviderConfigured(lane.provider)
  ) {
    return missingKeyModel(lane);
  }
  return withUsageTracking(
    withWireSafeToolCallIds(instantiateModel(lane.provider, lane.model)),
    lane.provider
  );
}

/** Ein Modell, das bei jedem Aufruf meldet, dass der Schlüssel seines Anbieters fehlt. */
function missingKeyModel(target: { provider: string; model: string }): LanguageModel {
  const fail = (): Promise<never> =>
    Promise.reject(
      new Error(
        `${target.provider.toUpperCase()}_API_KEY not set — cannot call ${target.provider}/${target.model}`
      )
    );
  return {
    specificationVersion: 'v3',
    provider: target.provider,
    modelId: target.model,
    supportedUrls: {},
    doGenerate: fail,
    doStream: fail,
  };
}

/** Gemma 4 31B bei Melious, in jedem Flavor. */
const MELIOUS_GEMMA_NAME = /^gemma-4-31b(?::balanced|:speed|:eco)?$/;

/**
 * Das Ziel, das ohne fehlenden API-Schlüssel erreichbar ist (`substituteMissingKey`).
 *
 * Gemma bleibt Gemma, nur beim anderen Host — seit Melious der Gemma-Primär
 * ist (28.10.2026), spiegeln sich die beiden Zweige. Cortecs ist zusätzlich
 * vorausbezahlt: ein leeres Guthaben antwortet mit 401 wie ein fehlender
 * Schlüssel, nur eben erst auf der Leitung. Der Schlüsseltest fängt den einen
 * Fall früh ab, die Ausweichkette den anderen.
 */
function substituteMissingKey(target: { provider: string; model: string }): {
  provider: string;
  model: string;
} {
  if (target.provider === 'melious' && !isProviderConfigured('melious')) {
    // Jeder Melious-Flavor der Gemma (`:balanced`, `:speed`, `:eco`) ist
    // dasselbe Modell wie Cortecs' `gemma-4-31b-it`. Nur der Name entscheidet,
    // nicht `PROVIDER_DEFAULTS.melious`: der Standard ist per
    // `MELIOUS_DEFAULT_MODEL` einstellbar und muss kein Gemma sein.
    if (MELIOUS_GEMMA_NAME.test(target.model) && isProviderConfigured('cortecs')) {
      log.warn(
        `MELIOUS_API_KEY not set — answering on Cortecs Gemma 4 instead (requested "${target.model}")`
      );
      return { provider: GEMMA_31B_ON_CORTECS.provider, model: GEMMA_31B_ON_CORTECS.model };
    }
    // Kein Ausweich für alles andere (Panda/DeepSeek, GLM, Gemma ohne Cortecs):
    // bis 12/2026 ging die Anfrage hier an Mistral, aber mit dem Melious-
    // Modellnamen, den Mistral nicht kennt (#6724). Der Standard des Anbieters
    // wäre Large 4 und hebt still eine Stufe, die die DE-Kostenregel sperrt.
    // Das Ziel bleibt stehen; `getModel` lässt es beim Aufruf mit dem fehlenden
    // Schlüssel scheitern.
    return target;
  }
  if (target.provider === 'cortecs' && !isProviderConfigured('cortecs')) {
    log.warn(
      `CORTECS_API_KEY not set — answering on Melious Gemma 4 instead (requested "${target.model}")`
    );
    return { provider: GEMMA_31B_ON_MELIOUS.provider, model: GEMMA_31B_ON_MELIOUS.model };
  }
  return target;
}

function instantiateModel(provider: ProviderName | string, modelId?: string): LanguageModel {
  switch (provider) {
    case 'mistral': {
      return getMistralChatModel(modelId || PROVIDER_DEFAULTS.mistral);
    }
    // Stillgelegt (./litellmRetired.ts). `getModel` biegt den Namen davor um,
    // dieser Zweig ist also der Auffang für einen künftigen dritten Aufrufer —
    // ein `throw` hier wäre eine Regression gegenüber dem tolerant gelesenen
    // F0-Namen, und ein Weiterreichen an den echten Proxy der Rückschritt.
    case 'litellm': {
      const retired = retireLiteLLM('litellm', modelId);
      return withGemmaChannelFilter(
        getCortecsProvider().chat(retired.model ?? PROVIDER_DEFAULTS.cortecs)
      );
    }
    // Melious serves Gemma 4 by default — same markers as on Cortecs, and the
    // chat door (routes/chat/agents/providers.ts) filters it already.
    case 'melious': {
      const melious = getMeliousProvider();
      return withGemmaChannelFilter(melious.chat(modelId || PROVIDER_DEFAULTS.melious));
    }
    case 'greenpt': {
      const greenpt = getGreenPTProvider();
      return greenpt.chat(modelId || PROVIDER_DEFAULTS.greenpt);
    }
    case 'cortecs': {
      // Der Denk-Pin sitzt im `fetch`, und zwar modellabhängig:
      // Cortecs ist ein Fan-out, und ein Unteranbieter im selben Katalog weist
      // `reasoning_effort: 'none'` mit HTTP 400 ab. Derselbe `fetch` trägt die
      // Souveränitäts-Weisung — siehe cortecsRequestPolicy.ts.
      const cortecs = getCortecsProvider();
      return withGemmaChannelFilter(cortecs.chat(modelId || PROVIDER_DEFAULTS.cortecs));
    }
    case 'hetzner': {
      return getHetznerProvider().chat(modelId || PROVIDER_DEFAULTS.hetzner);
    }
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

/**
 * Get default model for a provider
 */
export function getDefaultModel(provider: ProviderName | string): string {
  switch (provider) {
    case 'mistral':
      return PROVIDER_DEFAULTS.mistral;
    case 'litellm':
      return PROVIDER_DEFAULTS.litellm;
    case 'melious':
      return PROVIDER_DEFAULTS.melious;
    case 'greenpt':
      return PROVIDER_DEFAULTS.greenpt;
    case 'cortecs':
      return PROVIDER_DEFAULTS.cortecs;
    case 'hetzner':
      return PROVIDER_DEFAULTS.hetzner;
    default:
      return PROVIDER_DEFAULTS.mistral;
  }
}

/**
 * Normalize provider name to canonical form
 */
export function normalizeProviderName(provider: string): ProviderName {
  const lower = provider.toLowerCase();
  if (lower === 'litellm') return 'litellm';
  // F0: `regolo` wurde am 30.09.2026 aus dem Produkt genommen; der Name steht noch in
  // gespeicherten Konfigurationen und wird tolerant auf den Ersatzhost gelesen.
  if (lower === 'regolo') return 'cortecs';
  if (lower === 'melious') return 'melious';
  if (lower === 'greenpt') return 'greenpt';
  if (lower === 'cortecs') return 'cortecs';
  if (lower === 'hetzner') return 'hetzner';
  return 'mistral';
}
