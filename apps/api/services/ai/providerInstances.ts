/**
 * The ONE construction site for every AI provider client.
 *
 * There used to be two, built independently: `services/ai/providers.ts` (worker
 * pool path) and `routes/chat/agents/providers.ts` (chat path). They drifted in
 * every way two copies can — different base-URL handling, different failure
 * modes for a missing key, and, most consequentially, different `fetch`
 * wrappers. The GreenPT thinking-disable wrapper had to be threaded into both
 * by hand; a fix applied to one and not the other is invisible until a user
 * reports empty answers on one surface only.
 *
 * This module owns the singletons and their construction. It deliberately does
 * NOT own:
 *   - model aliasing / `AVAILABLE_MODELS` (chat-facing catalogue),
 *   - context windows (`CTX_FULL`/`CTX_VERDIGADO` — measured, not datasheet),
 *   - overflow lanes and the Verdigado slot,
 *   - loop policy (`autoPolicy.ts`).
 * Those are genuinely per-surface decisions and stay where they are.
 */
import { createMistral } from '@ai-sdk/mistral';
import { createOpenAI } from '@ai-sdk/openai';
import { wrapLanguageModel } from 'ai';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

import { cortecsBaseUrl } from './cortecsEndpoint.js';
import { cortecsFetchWithPolicy } from './cortecsRequestPolicy.js';
import { contentAsToolCall, forcedToolAsJsonSchema } from './forcedToolJsonSchema.js';
import { greenptFetchWithThinkingDisabled } from './greenptThinkingFetch.js';
import { litellmFetchWithThinkingDisabled } from './litellmThinkingFetch.js';
import { meliousFetch } from './meliousThinkingFetch.js';
import { HETZNER_BIENENELFE } from './models.js';

import type { LanguageModel, LanguageModelMiddleware } from 'ai';

const log = createLogger('providerInstances');

export const LITELLM_DEFAULT_BASE_URL = 'https://litellm.netzbegruenung.verdigado.net';
export const MELIOUS_BASE_URL = 'https://api.melious.ai/v1';
export const GREENPT_BASE_URL = 'https://api.greenpt.ai/v1';
export const HETZNER_DEFAULT_BASE_URL = 'https://inference.hetzner.com/v1';

/**
 * Mistral regional inference.
 *
 * `MISTRAL_API_URL` is the regional endpoint (EU by default): requests are
 * processed in EU/EFTA data centres and the payload never leaves the region —
 * which is what the Datenschutz page already promises users. Billed at 1.1×
 * list price.
 *
 * Probed against both endpoints on 2026-07-31 with our production key:
 *   EU serves the identical 60-model catalogue (zero models missing) and
 *   /v1/chat/completions incl. function calling, /v1/embeddings (byte-identical
 *   vectors to global — no Qdrant re-index needed), /v1/ocr and
 *   /v1/audio/{transcriptions,speech} all work.
 *   404 "no Route matched" on EU: /v1/files, /v1/conversations (Agents) and
 *   /v1/audio/voices. The first two keep using `MISTRAL_GLOBAL_API_URL`.
 *   /v1/audio/voices no longer matters: the speech synthesis moved to
 *   KugelAudio (`services/voice/ttsService.ts`) and the global client it was
 *   the sole reason for is gone.
 *   2026-10-21: EU dropped every embedding model (`Invalid model:
 *   mistral-embed`); embeddings now use the global endpoint, see
 *   `mistralEmbeddingClient` in `mistralClient.ts`.
 */
export const MISTRAL_GLOBAL_API_URL = 'https://api.mistral.ai/v1';
export const MISTRAL_EU_API_URL = 'https://api.eu.mistral.ai/v1';
export const MISTRAL_API_URL =
  env.MISTRAL_REGION === 'global' ? MISTRAL_GLOBAL_API_URL : MISTRAL_EU_API_URL;

let mistralInstance: ReturnType<typeof createMistral> | null = null;
let litellmInstance: ReturnType<typeof createOpenAI> | null = null;
let meliousInstance: ReturnType<typeof createOpenAI> | null = null;
let greenptInstance: ReturnType<typeof createOpenAI> | null = null;
let cortecsInstance: ReturnType<typeof createOpenAI> | null = null;
let hetznerInstance: ReturnType<typeof createOpenAI> | null = null;

/**
 * Mistral. Does NOT throw on a missing key — `createMistral` reads
 * `MISTRAL_API_KEY` from the environment itself, and the call fails at request
 * time with the provider's own error, which is more informative than ours.
 *
 * Chat completions and tool calling are fully supported regionally, so this
 * lane needs no global fallback.
 */
export function getMistralProvider(): ReturnType<typeof createMistral> {
  if (!mistralInstance) {
    mistralInstance = createMistral({
      baseURL: MISTRAL_API_URL,
      ...(env.MISTRAL_API_KEY && { apiKey: env.MISTRAL_API_KEY }),
      fetch: mistralWireFetch,
    });
  }
  return mistralInstance;
}

/**
 * Modelle, deren niedrigste angenommene Denkstufe nicht `none` ist. Die Mistral-API
 * lehnt `reasoning_effort: none` für Large 4 seit 29.10.2026 mit HTTP 400 ab
 * („supported values: high, low, medium"). Weil Large 4 der Ausweich für zähe
 * Gemma-Hosts und für Panda ist, scheiterte damit genau der Rückfall, der einen
 * Ausfall abfangen sollte (live: Planer, Leser und Schreiber im selben Turn).
 *
 * Umgeschrieben wird auf dem Draht, weil das SDK (@ai-sdk/mistral 4.0.71) nur
 * `none` und `high` kennt: eine Stufe `low` übersetzt es in `high`, und
 * `providerOptions.mistral.reasoningEffort` lässt nur diese beiden Werte zu.
 * `low` denkt gemessen ~60 Token (1,8 s), ohne Angabe ~160.
 */
// Mistral 5 Flash und Nano ebenso (am 18.12.2026 gemessen: `none` → 400 mit
// derselben Meldung, `low` → 37 bzw. 50 Token für „ok").
const MISTRAL_LOWEST_REASONING: Readonly<Record<string, string>> = {
  'mistral-large-4': 'low',
  'mistral-5-flash': 'low',
  'mistral-5-nano': 'low',
};

/**
 * Mistral 5 legt das Sampling selbst fest: jede Temperatur ausser 1.0, `top_p`
 * ≠ 1 und jede Penalty lehnt die API mit HTTP 400 ab („temperature is
 * controlled by reasoning_effort for this model; omit it or use 1.0.", live
 * 18.12.2026, mit und ohne `reasoning_effort`). Unsere Sampling-Tabelle
 * (`services/ai/config.ts`) setzt Temperaturen je Lane; ohne diese Bereinigung
 * fiel jeder Aufruf an Nano oder Flash still auf die Ausweichkette — Speed und
 * Ultra antworteten dann mit Gemma. Large 4 nimmt alles an.
 */
const MISTRAL_FIXED_SAMPLING = new Set(['mistral-5-flash', 'mistral-5-nano']);
const SAMPLING_FIELDS = ['temperature', 'top_p', 'presence_penalty', 'frequency_penalty'] as const;

/** Beide Draht-Korrekturen für Mistral: niedrigste Denkstufe statt `none`, kein Sampling für Mistral 5. */
const mistralWireFetch: typeof fetch = async (input, init) => {
  if (typeof init?.body !== 'string') return fetch(input, init);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    // Kein JSON-Body: unverändert senden.
    return fetch(input, init);
  }
  const model = typeof body.model === 'string' ? body.model : '';
  let changed = false;
  const lowest = MISTRAL_LOWEST_REASONING[model];
  if (lowest && body.reasoning_effort === 'none') {
    body.reasoning_effort = lowest;
    changed = true;
  }
  if (MISTRAL_FIXED_SAMPLING.has(model)) {
    for (const field of SAMPLING_FIELDS) {
      if (field in body) {
        delete body[field];
        changed = true;
      }
    }
  }
  return changed ? fetch(input, { ...init, body: JSON.stringify(body) }) : fetch(input, init);
};

/**
 * Modelle, die ohne `reasoning_effort` von selbst denken. Mistral Large 4 tut
 * das (live 14.10.2026, #4553: 800 Token Budget ganz im Denken, leere Antwort;
 * mit `none` 35 Token und die Antwort). Medium 3.5 und Small tun es nicht.
 * Unser Code liest „nicht gefragt" überall als „nicht denken" — hier wird das
 * für diese Modelle auf den Draht geschrieben. Ein gesetztes
 * `providerOptions.mistral.reasoningEffort` gewinnt im SDK weiter.
 */
// Mistral 5 Flash und Nano denken ebenfalls ungefragt (18.12.2026: Antwort
// ohne `reasoning_effort` kommt mit Denk-Teil).
const MISTRAL_THINKS_BY_DEFAULT = new Set(['mistral-large-4', 'mistral-5-flash', 'mistral-5-nano']);

const reasoningOffUnlessAsked: LanguageModelMiddleware = {
  transformParams: async ({ params }) =>
    params.reasoning === undefined || params.reasoning === 'provider-default'
      ? { ...params, reasoning: 'none' }
      : params,
};

/**
 * Mistral 5 kennt die Stufen `low`, `high` und `max` (live 18.12.2026, `medium`
 * → HTTP 400). @ai-sdk/mistral 4.0.98 führt die IDs nicht und erlaubt für
 * unbekannte Modelle nur `none` und `high` — `low` und `medium` gingen dann als
 * `high` hinaus, und ein Aufruf, der wenig denken wollte, dachte am meisten.
 * Die Stufe wird deshalb hier übersetzt und als Provider-Option gesetzt, die das
 * SDK unverändert durchreicht. `none` übernimmt der Draht (`mistralWireFetch`).
 * Ab @ai-sdk/mistral 4.0.104 stehen beide IDs mit `low`/`high`/`max` in der
 * Modell-Tabelle des SDK; mit dem Update der AI-SDK-Familie fällt diese
 * Middleware weg (die Sampling-Bereinigung oben nicht).
 */
const MISTRAL_5_EFFORT: Readonly<Record<string, 'low' | 'high' | 'max'>> = {
  minimal: 'low',
  low: 'low',
  medium: 'low',
  high: 'high',
  xhigh: 'max',
  max: 'max',
};
const MISTRAL_5 = new Set(['mistral-5-flash', 'mistral-5-nano']);

const mistral5Effort: LanguageModelMiddleware = {
  transformParams: async ({ params }) => {
    const effort = typeof params.reasoning === 'string' ? MISTRAL_5_EFFORT[params.reasoning] : null;
    const options = params.providerOptions?.mistral;
    if (!effort || options?.reasoningEffort != null) return params;
    return {
      ...params,
      providerOptions: {
        ...params.providerOptions,
        mistral: { ...options, reasoningEffort: effort },
      },
    };
  },
};

export function getMistralChatModel(modelId: string): LanguageModel {
  const model = getMistralProvider()(modelId);
  if (!MISTRAL_THINKS_BY_DEFAULT.has(modelId)) return model;
  const middleware = MISTRAL_5.has(modelId)
    ? [reasoningOffUnlessAsked, mistral5Effort]
    : reasoningOffUnlessAsked;
  return wrapLanguageModel({ model, middleware });
}

/**
 * LiteLLM (verdigado). Falls back to the well-known base URL when
 * `LITELLM_BASE_URL` is unset — the previous chat-path behaviour of throwing
 * would take down the overflow lane on a config omission, where the worker path
 * happily used the default. The `/v1` suffix is appended only when absent, so
 * both `…/verdigado.net` and `…/verdigado.net/v1` work.
 */
export function getLiteLLMProvider(): ReturnType<typeof createOpenAI> {
  if (!litellmInstance) {
    const baseURL = env.LITELLM_BASE_URL ?? LITELLM_DEFAULT_BASE_URL;
    litellmInstance = createOpenAI({
      baseURL: baseURL.endsWith('/v1') ? baseURL : `${baseURL}/v1`,
      apiKey: env.LITELLM_API_KEY ?? '',
      name: 'litellm',
      fetch: litellmFetchWithThinkingDisabled,
    });
  }
  return litellmInstance;
}

/**
 * Melious. Its chat-completions API is OpenAI-compatible and routes requests
 * between European inference providers. The model's `:balanced` suffix is part
 * of the model id (not a provider option), therefore callers can still choose
 * another documented Melious routing flavor explicitly when needed.
 */
export function getMeliousProvider(): ReturnType<typeof createOpenAI> {
  if (!meliousInstance) {
    const apiKey = env.MELIOUS_API_KEY;
    if (!apiKey) {
      throw new Error('MELIOUS_API_KEY environment variable is required');
    }
    meliousInstance = createOpenAI({
      baseURL: MELIOUS_BASE_URL,
      apiKey,
      name: 'melious',
      fetch: meliousFetch,
    });
  }
  return meliousInstance;
}

/**
 * GreenPT. Throws without a key — callers that want a fallback must ask for it
 * explicitly (see `isProviderConfigured`), not receive a different provider silently.
 *
 * Model caveat (probed against all 25 servable models, 2026-07-24): the
 * thinking lanes (gemma4, glm-5.2, kimi-*, minimax-m2.5, qwen3.5/3.6, green-r,
 * gpt-oss-120b) put the chain of thought in `message.reasoning` — a field the
 * AI SDK drops — while it still bills against `max_tokens`, so a tight output
 * budget yields empty `content`. `greenptFetchWithThinkingDisabled` is the
 * mitigation; `reasoning_effort` is deliberately NOT sent (per-backend
 * enum-restricted — see that module).
 */
export function getGreenPTProvider(): ReturnType<typeof createOpenAI> {
  if (!greenptInstance) {
    const apiKey = env.GREENPT_API_KEY;
    if (!apiKey) {
      throw new Error('GREENPT_API_KEY environment variable is required');
    }
    greenptInstance = createOpenAI({
      baseURL: GREENPT_BASE_URL,
      apiKey,
      name: 'greenpt',
      fetch: greenptFetchWithThinkingDisabled,
    });
  }
  return greenptInstance;
}

/**
 * Cortecs Sky Inference — der Host der Gemma-Lane seit 21.08.2026.
 *
 * WAS DIESER UMZUG IST UND WAS NICHT. Cortecs vermittelt `gemma-4-26b-a4b-it`
 * gemessen an SCALEWAY (Header `x-cortecs-provider`, 21.08.2026) — dieselben
 * Gewichte auf derselben Hardware, ein Vermittler davor. Der Wechsel betrifft
 * also den Vertragspartner, nicht den Verarbeitungsort: für
 * `services/usage/energyFootprint.ts` und die Datenschutzerklärung bleibt
 * Paris/DC5 die richtige Auskunft, solange der Header das sagt.
 *
 * Wer die Modell-Liste erweitert, prüft den Header nach: die Zuordnung
 * Modell → Unteranbieter ist Cortecs' Entscheidung, nicht unsere. Elf der 25
 * Katalogmodelle lagen an dem Tag auf Scaleway, andere auf `mistral`,
 * `infercom` und `ovh`.
 *
 * Der `fetch` trägt zweierlei: den modellabhängigen Denk-Pin und die
 * Souveränitäts-Weisung (nur Unterauftragnehmer mit Zero Data Retention in der
 * EU/im EWR), samt Nachprüfung am Antwort-Header. Warum beides dort und nicht
 * bei den Aufrufern steht — und warum der Filter allein nicht trägt — steht in
 * cortecsRequestPolicy.ts.
 *
 * Wirft ohne Schlüssel, aus demselben Grund wie GreenPT: ein
 * Aufrufer landet nicht durch stille Ersetzung woanders.
 */
export function getCortecsProvider(): ReturnType<typeof createOpenAI> {
  if (!cortecsInstance) {
    const apiKey = env.CORTECS_API_KEY;
    if (!apiKey) {
      throw new Error('CORTECS_API_KEY environment variable is required');
    }
    cortecsInstance = createOpenAI({
      baseURL: cortecsBaseUrl(),
      apiKey,
      name: 'cortecs',
      fetch: cortecsFetchWithPolicy,
    });
  }
  return cortecsInstance;
}

/**
 * Hetzner AI Inference (vLLM hinter einer OpenAI-kompatiblen Fläche).
 *
 * Bienenelfe 1 denkt ungefragt und legt das Denken in `message.reasoning`, ein
 * Feld, das das AI SDK nicht liest — gemessen 19.12.2026: 199 von 200
 * `max_tokens` im Denken, `content` leer. `reasoning_effort: 'none'` schaltet es
 * ab (0 Denk-Tokens, Antwort in 0,26 s); gesetzt wird es nur, wenn der Aufrufer
 * keine Stufe nennt — dieselbe Regel wie bei Melious.
 *
 * Einen erzwungenen Werkzeugaufruf (`tool_choice: 'required'`, so fragt
 * `aiObject`) lehnt Hetzner ab: „response_template parsing cannot guarantee
 * required tool choice without a format-compatible structural grammar"
 * (19.12.2026, jeder Sharepic-Entwurf). `json_schema` nimmt es an — derselbe
 * Umweg wie bei Melious (`forcedToolAsJsonSchema`).
 *
 * Wirft ohne Schlüssel, wie Cortecs und GreenPT.
 */
// `Aleph-Alpha/Kolibri-1` ist der alte Name desselben Modells (models.ts).
const HETZNER_NO_FORCED_TOOL = new Set([HETZNER_BIENENELFE.model, 'Aleph-Alpha/Kolibri-1']);

const HETZNER_FINISH_NOTE =
  'Rufe jetzt kein Werkzeug auf und schreibe keinen Werkzeugaufruf. Antworte der Person direkt mit dem vorhandenen Material.';
const hetznerFetch: typeof fetch = async (input, init) => {
  if (typeof init?.body !== 'string') return fetch(input, init);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    return fetch(input, init);
  }
  if (!body.messages) return fetch(input, init);
  if (body.reasoning_effort == null) body.reasoning_effort = 'none';
  // Bienenelfe schreibt bei `tool_choice: 'none'` den Aufruf, den es nicht
  // machen darf, als JSON-Text in die Antwort (`{"name": "web_search", …}`),
  // auch wenn der System-Prompt „Rufe KEINE Tools mehr auf" sagt. Gemessen
  // 19.12.2026: Anweisung im System-Prompt 5/6 Lecks, als letzte Nachricht 0/6.
  if (body.tool_choice === 'none' && Array.isArray(body.messages)) {
    body.messages = [
      ...(body.messages as unknown[]),
      { role: 'system', content: HETZNER_FINISH_NOTE },
    ];
  }
  const forcedTool = forcedToolAsJsonSchema(body, HETZNER_NO_FORCED_TOOL);
  const response = await fetch(input, { ...init, body: JSON.stringify(body) });
  return forcedTool && response.ok ? contentAsToolCall(response, forcedTool) : response;
};

export function getHetznerProvider(): ReturnType<typeof createOpenAI> {
  if (!hetznerInstance) {
    const apiKey = env.HETZNER_API_KEY;
    if (!apiKey) {
      throw new Error('HETZNER_API_KEY environment variable is required');
    }
    hetznerInstance = createOpenAI({
      baseURL: env.HETZNER_BASE_URL ?? HETZNER_DEFAULT_BASE_URL,
      apiKey,
      name: 'hetzner',
      fetch: hetznerFetch,
    });
  }
  return hetznerInstance;
}

export interface RouteOptions {
  /**
   * Veto des Aufrufers gegen ein AUSWEICH-Ziel. Greift nur, wenn das Primär als
   * zäh vermerkt ist und die Kette in `modelSiblings` ein Ersatzpaar sucht —
   * das Primär selbst wählt der Aufrufer ohnehin. Zweck: eine Slot-Regel, die
   * eine Ebene höher fällt (z. B. AVOID_AS_SYNTH), gilt auch für den Ausweich.
   */
  acceptTarget?: (target: { provider: string; model: string }) => boolean;
  /**
   * Ohne API-Schlüssel auf einen anderen Anbieter ausweichen statt zu werfen
   * (Melious ↔ Cortecs bei Gemma, sonst Mistral). Die Chat-Tür setzt das: ein
   * Zug, der auf einer anderen Lane antwortet, schlägt einen 500. Hintergrund-
   * und Worker-Pfade lassen es aus und scheitern laut — eine bewusste
   * Produktentscheidung, keine Drift.
   */
  substituteMissingKey?: boolean;
}

/**
 * Whether a provider has the configuration it needs.
 *
 * `anthropic` is deliberately always false: the Bedrock lane was removed and
 * the name survives only in vestigial regexes (see CLAUDE.md).
 */
export function isProviderConfigured(provider: string): boolean {
  switch (provider) {
    case 'mistral':
      return !!env.MISTRAL_API_KEY;
    case 'cortecs':
      return !!env.CORTECS_API_KEY;
    case 'litellm':
      // The base URL has a default, so only the key is a hard requirement.
      return !!env.LITELLM_API_KEY;
    case 'melious':
      return !!env.MELIOUS_API_KEY;
    case 'greenpt':
      return !!env.GREENPT_API_KEY;
    case 'hetzner':
      return !!env.HETZNER_API_KEY;
    case 'anthropic':
      return false;
    default:
      return false;
  }
}

/** One-shot startup log of which lanes are usable. Replaces a `console.log`
 *  that fired on EVERY `isProviderConfigured` call — several times per turn. */
let logged = false;
export function logProviderAvailability(): void {
  if (logged) return;
  logged = true;
  const lanes = ['mistral', 'litellm', 'melious', 'greenpt', 'cortecs', 'hetzner']
    .map((p) => `${p}=${isProviderConfigured(p) ? 'ok' : 'not configured'}`)
    .join(' · ');
  log.info(`Provider availability: ${lanes}`);
}
