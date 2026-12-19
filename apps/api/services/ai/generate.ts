/**
 * The typed way to ask a model for something. Seit dem 16.08.2026 der einzige.
 *
 * Der Vorgänger nahm einen untypisierten Umschlag — `type` als bare string,
 * OpenAI-Drahtnamen in den Optionen (`max_tokens`, `top_p`), ein Ergebnis
 * `{content, success, …}`, das jede Aufrufstelle sofort wieder auspackte. Er
 * existierte, weil er einmal über eine `worker_threads`-Grenze serialisiert
 * wurde. Die Grenze fiel, das Packen blieb, und mit Welle 3 ist auch das weg:
 * `AiClient`, `aiService.ts` und `app.locals.aiClient` gibt es nicht mehr.
 *
 * These three functions are what the call sites actually do, named:
 *
 *   aiText    prompt in, string out
 *   aiObject  schema in, typed value out
 *   aiTools   real tool calling, raw SDK result out
 *
 * IMPORTANT — this does NOT reimplement generation: the call itself is
 * `executeProvider`, dieselbe Funktion, die der Umschlag erreichte. Geroutet
 * wird über die Tabelle in `lanes.ts` (`resolveLane`/`laneTarget`/
 * `laneFallback`).
 *
 * Die Tabelle ist die einzige Routing-Quelle: die if/else-Kette, die sie
 * ersetzt hat (`providers/providerSelector.ts`), ist gelöscht. Eine Prompt-Config
 * bringt kein `model` und keinen `provider` mit; `promptConfigRouting.vitest.ts`
 * verbietet beides in allen Configs.
 *
 * Was kein Test abdeckt: ein `type` ohne Zeile in `AI_LANES`.
 * `resolveLane` schickt ihn auf `default` und protokolliert das — richtig für
 * einen Typ, den niemand geroutet hat, falsch für die Aufrufstellen, die eine
 * Stufe aus `intermediateLanes.ts` oder ein Provider/Modell-Paar hart benennen.
 * Die sagen das mit `AiCall.pinned` und routen an der Tabelle vorbei, ohne die
 * Warnung; siehe dort.
 */

import { parsePartialJson } from 'ai';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { AiProviderError, classifyProviderError } from '../providers/providerErrors.js';

import { executeProvider } from './execution/index.js';
import { GEMMA_31B_PRIMARY } from './gemmaHosts.js';
import { intermediateLane } from './intermediateLanes.js';
import { genericFallbackForContext, laneFallback, laneTarget, resolveLane } from './lanes.js';
import { retireLiteLLM } from './litellmRetired.js';
import { currentRestrictLarge4, filterLarge4Stages, isLarge4Target } from './modelCostPolicy.js';
import { jsonCandidatesFromText } from './structuredParsing.js';

import type { IntermediateLaneId } from './intermediateLanes.js';
import type { LaneId } from './lanes.js';
import type { ModelRef } from './models.js';
import type { ProviderName } from './providers.js';
import type { StructuredValidation } from './structuredParsing.js';
import type { AIRequestData, AIRequestOptions, AiReasoning, AiResult, Tool } from './types.js';

const log = createLogger('AiObject');

export interface AiCall {
  /**
   * What kind of request this is.
   *
   * It reaches the engine verbatim — sampling (`services/ai/config.ts`) is keyed
   * off it — and, unless `pinned` says otherwise, it also picks the row in
   * `AI_LANES` that routes the call. `resolveLane` accepts any string and logs
   * the ones it does not know, so a dynamic caller stays possible.
   */
  lane: LaneId | string;
  system?: string;
  /** The single-user-turn case, which is most of them. */
  prompt?: string;
  /** For multi-turn. Same shape the envelope took; SDK conversion happens once,
   *  inside `execute`. */
  messages?: AIRequestData['messages'];
  temperature?: number;
  maxOutputTokens?: number;
  topP?: number;
  /**
   * Wall clock for the whole call, fallback chain included. Defaults to
   * `env.REQUEST_TIMEOUT` (120 s), which is measured against an interactive
   * answer. A step that runs AFTER the stream has closed has a different
   * yardstick — there, waiting is cheaper than failing — and says so; see
   * `agentPipeline`'s `step.timeoutMs`.
   */
  timeoutMs?: number;
  /**
   * Longest any provider but the last may take. Without it the primary gets
   * everything the chain does not reserve (20 s per provider behind it), so a
   * slow primary leaves the reliable last fallback 20 s — too little for a long
   * structured answer (KI-Schnitt stage A, 08.12.2026: Melious 80 s, Cortecs
   * 20 s, Mistral 20 s, no answer). The last provider still gets the rest.
   */
  maxAttemptMs?: number;
  /**
   * The caller gave up. Aborts the provider request in flight and stops the
   * chain and any repair attempt — without it, a call the caller no longer
   * waits for runs to its own deadline and is billed (#5115).
   */
  signal?: AbortSignal;
  /**
   * Provider and model the CALLER chose, instead of the routing table.
   *
   * The lane registry answers "who writes this kind of text". A large family of
   * call sites is not asking that: the resolvers, the summarizer, the compute
   * nodes and the quality gate name a stage in
   * `services/ai/intermediateLanes.ts` — the registry that decides who does the
   * small work that never reaches a reader — and that decision was made against
   * measurements recorded there, not against a lane. They pass a `type` with no
   * row in `AI_LANES`, so without this field the facade would send every one of
   * them to `default` and log it as an oversight.
   *
   * A stage id is the form to prefer, because it names the decision. The
   * `{provider, model}` pair is for the four call sites that pin a literal
   * (litellm/verdigado-pro on `text_adjustment`, mistral on
   * `search_enhancement`) and for `agentPipeline`, which picks its target at
   * runtime from a stage plus its hedge.
   *
   * Pinning replaces the ROUTING decision only. The type still drives sampling,
   * and the failover chain still runs — on each provider's own default model,
   * wie es der Umschlag für einen gepinnten Aufruf tat.
   */
  pinned?:
    IntermediateLaneId | { provider: ProviderName; model: string; fallback?: readonly ModelRef[] };
  /** Feeds the platform-specific sampling table (`services/ai/config.ts`). */
  platforms?: readonly string[];
  /**
   * Constrained JSON decoding — the wire field, not a prompt request.
   *
   * Here rather than left to the caller because the envelope spells it
   * `response_format: {type:'json_object'}`, and a text call site that migrates
   * to `aiText` without it silently loses JSON mode: `execute.ts` reads the
   * option and wraps the model in `defaultSettingsMiddleware`, so dropping it
   * turns a constrained answer back into "asking nicely in the prompt", which
   * is what those eight call sites believed they were doing before the adapter
   * learned to read it.
   *
   * Orthogonal to `aiObject`, which forces a TOOL call. Use this when the
   * caller parses prose-shaped JSON itself.
   */
  json?: boolean;
  /**
   * Let the model reason before it answers. Omitted, every lane keeps its
   * provider's off switch: `meliousFetch` sends `reasoning_effort: 'none'`,
   * Large 4 is held at `low`. Set, it reaches the wire as `reasoning_effort`
   * and the off switches leave it alone.
   *
   * Reasoning tokens count against `maxOutputTokens` and Melious returns them
   * in a field the SDK does not read: budget for them, or a long think ends as
   * a call without an answer.
   */
  reasoning?: AiReasoning;
}

/**
 * Fails after the lane's primary and its whole fallback chain.
 *
 * An `AiProviderError`, because `code`/`retryable` is what the route layer
 * branches on (`sseHelpers` distinguishes rate limit / provider down / bad
 * request / retryable). Der Umschlag klassifizierte an seiner eigenen Grenze; seit er weg ist, ist
 * dies die einzige Stelle, an der ein Provider-Fehler zu einem typisierten wird
 * — ohne sie käme jeder Ausfall als nacktes `internal` beim Client an, dieselbe
 * Regression, die der stillgelegte `worker_threads`-Pool hinterliess, als er
 * die einzige `AiProviderError`-Konstruktion mitnahm.
 *
 * `cause` stays the last provider error: it is what holds the status code the
 * classifier walks the chain to find, and callers that log it want the real
 * stack rather than this wrapper's.
 */
export class NoAnswerError extends AiProviderError {
  constructor(lane: string, options?: ErrorOptions) {
    // The last provider's own message is quoted, not just carried as `cause`:
    // this string is what a caller logs and what `aiObject` reports back as its
    // failure, and "no provider answered" alone says nothing about which of a
    // 503, a rejected request and a rate limit it was.
    const reason = options?.cause instanceof Error ? `: ${options.cause.message}` : '';
    super(
      `No provider produced an answer for lane "${lane}"${reason}`,
      classifyProviderError(options?.cause),
      options
    );
    this.name = 'NoAnswerError';
  }
}

/**
 * Provider and model for this call — the only place the two ways of choosing
 * them meet.
 *
 * `MAIN_LLM_OVERRIDE` reaches a pinned call as well, and it takes the MODEL
 * only: the pin keeps its provider. Das ist kein Entwurf, sondern das Verhalten,
 * das der Umschlag hatte — `selectProviderAndModel` liess das Override auf
 * beiden Feldern gewinnen, danach entschied `data.provider || selection.provider`
 * über den Adapter, sodass der Pin den Adapter behielt und das Modell nicht.
 */
function targetFor(call: AiCall): { provider: ProviderName; model: string | null } {
  const chosen =
    call.pinned == null
      ? laneTarget(resolveLane(call.lane))
      : (() => {
          const pin = typeof call.pinned === 'string' ? intermediateLane(call.pinned) : call.pinned;
          return {
            provider: pin.provider,
            model: process.env.MAIN_LLM_OVERRIDE || pin.model,
          };
        })();

  // Ein stillgelegtes Ziel wird HIER umgebogen und nicht erst in `getModel`.
  // Der Unterschied ist nicht kosmetisch: `execute.ts` prüft
  // `isProviderConfigured(provider)` und WIRFT, bevor `getModel` überhaupt
  // drankäme — ein Pin auf litellm wäre ohne Schlüssel ein harter Fehler statt
  // einer Antwort. Ausserdem schreibt der Adapter den Provider- und Modellnamen
  // ins Protokoll; genau diese Zeile hat in #3064 den falschen Eindruck erweckt,
  // eine Lane habe gpt-oss ANGEFRAGT. Siehe ./litellmRetired.ts.
  const live = retireLiteLLM(chosen.provider, chosen.model);
  // DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): gepinnte interne
  // Aufrufe (z. B. Sharepic-RESCUE) sind Nebenaufgaben und bekommen auch in
  // einem Ultra-Chat keine Large-4-Freigabe — im beschränkten Kontext wird das
  // Ziel auf den Gemma-Primär umgebogen.
  if (currentRestrictLarge4() && isLarge4Target(live.provider, live.model)) {
    return { provider: GEMMA_31B_PRIMARY.provider, model: GEMMA_31B_PRIMARY.model };
  }
  return { provider: live.provider as ProviderName, model: live.model };
}

/**
 * A pinned call has no lane row to read a chain off, and asking `resolveLane`
 * for one would produce the "nobody routed this" warning the pin exists to
 * answer. Ein Pin, der seine Kette selbst trägt — eine Route aus
 * `tierRoutes.ts` oder eine Stufe aus `INTERMEDIATE_LANES` —, bekommt diese;
 * ein nacktes `{provider, model}` die generische (`GENERIC_FALLBACK`), die,
 * die jeder gepinnte Typ über den Umschlag erreichte. Im beschränkten
 * DE-Kontext entfällt die Large-4-Stufe.
 */
function fallbackFor(call: AiCall): readonly ModelRef[] {
  if (call.pinned == null) return laneFallback(resolveLane(call.lane));
  const own =
    typeof call.pinned === 'string' ? intermediateLane(call.pinned).fallback : call.pinned.fallback;
  if (own) return filterLarge4Stages(own);
  // Die generische Kette lässt den Anbieter des Pins aus (ein zweites Modell
  // dort teilt seinen Ausfall); eine eigene Kette hat ihre Stufen selbst gewählt.
  const pinned = call.pinned;
  const pinnedProvider =
    typeof pinned === 'string' ? intermediateLane(pinned).provider : pinned.provider;
  return genericFallbackForContext().filter((stage) => stage.provider !== pinnedProvider);
}

/**
 * The engine's request shape.
 *
 * `type` is the caller's own string, NOT the resolved lane. Routing is only one
 * of two things the type decides: `getGenerationConfig` (services/ai/config.ts)
 * keys sampling off it too, and it knows names `AI_LANES` does not —
 * `web_search_summary` is 0.2 there, `crawler_agent` 0.1, `chat_rerank` 0.
 * Sending the resolved lane would silently sample every unrouted type at the
 * 0.35 catch-all.
 */
function toEnvelope(
  call: AiCall,
  model: string | null,
  extra: Partial<AIRequestOptions> = {},
  /** Die Frist DIESES Versuchs (`attemptBudget`), nicht die des Aufrufers.
   *  `execute.ts` macht daraus das Abbruchsignal des Anbieters. */
  timeoutMs?: number,
  hooks: ChainHooks = {}
): AIRequestData {
  const options: AIRequestOptions = {
    ...extra,
    ...(call.temperature != null && { temperature: call.temperature }),
    ...(call.maxOutputTokens != null && { max_tokens: call.maxOutputTokens }),
    ...(call.topP != null && { top_p: call.topP }),
    ...(call.json === true && { response_format: { type: 'json_object' as const } }),
    ...(call.reasoning != null && { reasoning: call.reasoning }),
    ...(model != null && { model }),
  };

  return {
    type: call.lane,
    ...(call.system != null && { systemPrompt: call.system }),
    messages: call.messages ?? [{ role: 'user' as const, content: call.prompt ?? '' }],
    options,
    ...(timeoutMs != null && { timeoutMs }),
    ...(call.signal != null && { signal: call.signal }),
    ...(call.platforms != null && { metadata: { platforms: [...call.platforms] } }),
    ...(hooks.onToolInputText != null && { onToolInputText: hooks.onToolInputText }),
  };
}

/** Listeners that ride along a call without being part of what the model sees. */
interface ChainHooks {
  onToolInputText?: (text: string) => void;
}

/**
 * Die kleinste Frist, mit der ein Versuch noch etwas werden kann.
 *
 * Sie ist die Recheneinheit der Aufteilung unten, in beide Richtungen: so viel
 * wird jedem Anbieter HINTER dem laufenden zurückgelegt, und so viel behält der
 * laufende mindestens. 20 s ist an der schnellsten Adresse der Kette gemessen —
 * Cortecs schreibt mit 210,7 tok/s (`gemmaHosts.ts`) in dieser Zeit rund 4000
 * Tokens, also ein ganzes Dokument. Weniger zurückzulegen hiesse, einen Aufruf
 * aufzumachen, der nicht fertig werden kann; mehr hiesse, die vorderen
 * Anbieter zu verhungern, die die eigentliche Antwort liefern sollen.
 */
const MIN_VIABLE_ATTEMPT_MS = 20_000;

/**
 * Was DIESER Versuch höchstens verbrauchen darf.
 *
 * Ohne diese Aufteilung ist die Ausweichkette tote Zeile, und zwar genau dann,
 * wenn man sie braucht. Die Wanduhr unten deckt die GANZE Kette (120 s,
 * `env.REQUEST_TIMEOUT`); GreenPT bringt in `greenptThinkingFetch.ts` seine
 * EIGENE Frist von ebenfalls 120 s mit. Zwei gleiche Zahlen, und der Primär
 * verschluckt das gesamte Budget: die äussere Uhr feuert im selben Moment, in
 * dem der Anbieter aufgäbe, also kam nie ein zweiter an die Reihe. Live am
 * 28.08.2026 auf `doc_generation`: zwei `aiObject`-Versuche à 120 s, vier
 * Minuten Warten, HTTP 500 — und in keinem der beiden lief ein einziger
 * Ausweichanbieter.
 *
 * ZURÜCKGELEGT WIRD FÜR DIE GANZE KETTE, nicht für den nächsten allein. Eine
 * feste Reserve für „einen weiteren" sieht aus wie eine Lösung und ist bei
 * einer Kette ab drei Anbietern keine: sie garantiert immer genau einen Zug,
 * egal wie viele dahinter stehen. Mit 45 s fest bekam `doc_generation`
 * (damals fünf Anbieter) `greenpt`=75 s, `cortecs`=45 s — und die übrigen
 * Glieder liefen NIE, auch nicht, wenn noch Zeit gewesen wäre. Die
 * vier-tiefen Ketten aller anderen Lanes verloren ebenso ihre letzten zwei.
 *
 * Mit der Skalierung bekommt jeder Anbieter einen Zug, und die kürzere Kette
 * den grosszügigeren Primär — was richtig herum ist, denn der Primär ist das
 * für diese Lane GEWÄHLTE Modell und beantwortet den Normalfall:
 *
 *   4 Anbieter, 120 s   greenpt 60 s │ cortecs 20 │ melious 20 │ mistral 20
 *   3 Anbieter, 120 s   mistral 80 s │ cortecs 20 │ melious 20
 *   4 Anbieter, 240 s   greenpt 180 s │ … je 20
 *
 * Reicht die Frist des Aufrufers nicht für alle, verhungert der Schwanz
 * weiterhin — daran ist nichts zu rechnen: fünf Anbieter brauchen 5 × 20 s,
 * und wer weniger mitgibt, bekommt weniger Anbieter.
 * Ungesagt bleibt es nicht: `runChain` protokolliert, wer nicht mehr drankam.
 */
function attemptBudget(remainingMs: number, providersLeft: number): number {
  if (providersLeft <= 1) return remainingMs;
  const reserved = Math.min(
    MIN_VIABLE_ATTEMPT_MS * (providersLeft - 1),
    Math.max(remainingMs - MIN_VIABLE_ATTEMPT_MS, 0)
  );
  // Der Boden ist auf die Restfrist geklemmt. Ohne `Math.min` gibt er mehr aus,
  // als überhaupt noch da ist — bei 5 s Rest volle 20 s —, und dann ist die
  // Frist dieses Versuchs grösser als die der ganzen Kette. Die äussere Uhr
  // fängt das zwar auf, aber `abortSignal` und Fehlertext lögen beide über die
  // Zeit, die der Anbieter wirklich hatte. Erreichbar nur über ein knappes
  // `AiCall.timeoutMs` (heute setzt das niemand unter 240 s), also latent —
  // die Vorgängerformel hatte die Klemme, diese hatte sie verloren.
  return Math.max(remainingMs - reserved, Math.min(remainingMs, MIN_VIABLE_ATTEMPT_MS));
}

/**
 * Die HARTE Zusicherung neben dem Abbruchsignal.
 *
 * `execute.ts` reicht dieselbe Frist als `abortSignal` an den Anbieter durch,
 * was den aufgegebenen Aufruf tatsächlich beendet statt ihn weiterlaufen zu
 * lassen. Das Rennen hier bleibt trotzdem stehen: die Bauart des Fehlers, den
 * dieser Code behebt, ist ein Anbieter, der seine eigene Frist nicht einhält.
 * Sich darauf zu verlassen, dass er die nächste einhält, wäre derselbe Fehler
 * noch einmal.
 */
async function withBudget<T>(work: Promise<T>, ms: number, provider: ProviderName): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${provider} did not answer within ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runChain(
  call: AiCall,
  extra: Partial<AIRequestOptions>,
  deadline: number,
  hooks: ChainHooks
): Promise<AiResult> {
  const target = targetFor(call);
  const chain: { provider: ProviderName; model: string | null }[] = [
    target,
    // Nur das Ziel des Primärs selbst entfällt: `fallbackFor` hat den Anbieter
    // dort schon herausgenommen, wo die generische Kette gilt, und eine eigene
    // Kette (Balanced: `:speed` hinter `:balanced`) führt denselben Anbieter mit
    // Absicht.
    ...fallbackFor(call).filter(
      (stage) => !(stage.provider === target.provider && stage.model === target.model)
    ),
  ];

  const requestId = `gen_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  let lastError: Error | undefined;

  for (const [index, stage] of chain.entries()) {
    const { provider, model } = stage;
    // Abgebrochen heisst: niemand wartet mehr — kein Ausweichanbieter.
    if (call.signal?.aborted) {
      lastError = new Error(`aborted by caller after ${index} provider(s)`);
      break;
    }
    const remaining = deadline - Date.now();
    // Einen Aufruf noch aufzumachen, dessen Frist schon abgelaufen ist, kostet
    // Tokens und kann nichts mehr liefern. Keine stille Kürzung: wer nicht mehr
    // drankam, steht im Protokoll — sonst liest sich ein erschöpftes Budget
    // hinterher wie eine Kette, die alles versucht hat.
    if (remaining <= 0) {
      log.warn(
        `[${String(call.lane)}] budget spent after ${index} provider(s) — never tried: ${chain
          .slice(index)
          .map((s) => s.provider)
          .join(', ')}`
      );
      break;
    }
    const isLast = index === chain.length - 1;
    const budget =
      call.maxAttemptMs !== undefined && !isLast
        ? Math.min(attemptBudget(remaining, chain.length - index), call.maxAttemptMs)
        : attemptBudget(remaining, chain.length - index);

    // Every stage answers on the model it names. Carrying the primary's model
    // down the chain instead would post `gemma4` at LiteLLM and
    // `mistral-small-4-119b` at Mistral: each fallback would fail on an unknown
    // model, so the chain would look like failover and never once catch
    // anything. Until 12/2026 a fallback answered on its provider's default
    // (`model: null`) instead — that is how #3064 reached a thinking model.
    try {
      const result = await withBudget(
        executeProvider(provider, requestId, toEnvelope(call, model, extra, budget, hooks)),
        budget,
        provider
      );
      if (result.content || result.stop_reason === 'tool_use') return result;
      lastError = new Error(`Empty response from ${provider}`);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
    // Ohne diese Zeile ist ein Wechsel in der Kette unsichtbar: das Protokoll
    // des 28.08.2026 zeigte den Fehlschlag und die 500, aber nirgends, dass
    // niemand hinter GreenPT drangekommen war.
    const next = chain[index + 1];
    if (next) {
      log.warn(
        `[${String(call.lane)}] ${provider} failed after ${budget}ms budget (${lastError.message}) — trying ${next.provider}`
      );
    }
  }

  throw new NoAnswerError(String(call.lane), { cause: lastError });
}

/**
 * Run one request on the lane's provider, then down its fallback chain, under a
 * wall clock.
 *
 * "Empty counts as failure" is deliberate: a
 * provider that answers with nothing has not answered, and the next one should
 * get a turn. When the whole chain is spent, `NoAnswerError` classifies the last
 * failure — see there for why this path has to do that itself.
 *
 * The clock covers the WHOLE chain, not one attempt, because that is what der Umschlag tat
 * (`executeWithTimeout`) und weil eine
 * per-attempt budget would let a three-provider chain run three times as long as
 * the caller allowed. Every migrating call site brings this expectation with it:
 * the envelope has no timeout field of its own, so the 120 s default (`env
 * .REQUEST_TIMEOUT`) is the only thing standing between a hung provider and a
 * turn that never ends — a facade without it would drop that ceiling silently.
 *
 * Diese Decke ist die einzige Uhr geblieben, und das war zu wenig: sie sagt,
 * wann die Kette ENDET, aber nichts darüber, wie sie das Budget verteilt. Ein
 * Primär mit eigener 120-s-Frist bekam es deshalb ganz. Seit dem 28.08.2026
 * teilt `attemptBudget` es auf, INNERHALB dieser Decke — die Zusicherung hier
 * ändert sich nicht, sie bekommt nur eine zweite unter sich.
 *
 * Der Zeitgeber bricht den Anbieteraufruf weiterhin nicht ab; das tut jetzt
 * das Abbruchsignal, das `execute.ts` aus der Versuchsfrist baut.
 */
async function runWithFallback(
  call: AiCall,
  extra: Partial<AIRequestOptions> = {},
  hooks: ChainHooks = {}
) {
  const timeoutMs = call.timeoutMs ?? env.REQUEST_TIMEOUT;
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      runChain(call, extra, Date.now() + timeoutMs, hooks),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new NoAnswerError(String(call.lane), {
                cause: new Error(`Request timeout after ${timeoutMs}ms`),
              })
            ),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Plain text.
 *
 * Returns the string, not `{content, success}`: every text call site does
 * `result.content || ''` or throws on `!success` immediately, so the envelope
 * is ceremony. Throwing on an empty answer is a real change from that idiom —
 * `|| ''` turns a failed generation into a blank section that renders as if it
 * had worked — and it is the behaviour worth having.
 */
export async function aiText(call: AiCall): Promise<string> {
  const result = await runWithFallback(call);
  return (result.content ?? '').trim();
}

/**
 * `cause` is set only when the LAST attempt died on the provider chain: an
 * earlier outage followed by a rejected structure is a model failure, not a
 * provider failure, and a route must not answer it with "try again later".
 */
export type StructuredResult<T> =
  { ok: true; data: T } | { ok: false; error: string; cause?: AiProviderError };

export interface AiObjectCall<T> extends AiCall {
  /** Shown to the model. Keep it LOOSE — strict provider schema modes reject
   *  `default`, and gpt-oss/mistral handle deeply nested unions poorly. The
   *  strictness lives in `validate`. */
  schema: Record<string, unknown>;
  toolName: string;
  toolDescription: string;
  /**
   * The single gate. Runs on the tool call AND on JSON recovered from a text
   * answer — see "One validator, two transports" above. `attempt` is the
   * model attempt (1-based) the input came from, out of `attempts`: a failed
   * attempt may run it never or once per text candidate.
   */
  validate: (input: unknown, attempt: number, attempts: number) => StructuredValidation<T>;
  /**
   * A second gate for checks that need a request of their own (sharepic figure
   * claims ask a decision model, #5480). Runs only on a value `validate`
   * accepted; a string is an objection and goes back as a repair turn, exactly
   * like a validation error. Kept apart from `validate` so that one stays
   * synchronous and cheap — it runs once per text candidate.
   */
  confirm?: (value: T, attempt: number, attempts: number) => Promise<string | null>;
  attempts?: number;
  /** Log prefix, e.g. 'pdf'. Defaults to the tool name. */
  label?: string;
  /**
   * The tool-call arguments written so far, parsed leniently, while the model
   * is still writing — for a UI that fills in as the answer arrives. Setting it
   * makes the call stream; leaving it out changes nothing.
   *
   * Every report is the WHOLE object so far, not a delta. A new provider in the
   * fallback chain or a repair turn starts from an empty object again, so the
   * listener sees the draft shrink and regrow; it must replace, not merge.
   * The value is UNVALIDATED: `validate` runs only on the finished call, so a
   * listener that shows it applies the same limits itself.
   */
  onPartial?: (partial: Record<string, unknown>) => void;
}

/**
 * The tool call by NAME, in either transport the adapters produce.
 *
 * Deliberately not "whatever the first tool call was": a call for a different
 * tool is a wrong answer, and letting it through would hand the caller's
 * `validate` an object from another schema instead of triggering the repair
 * turn that names the problem.
 */
function extractToolInput(result: AiResult, toolName: string): unknown {
  const call = result.tool_calls?.find((c) => c.name === toolName);
  if (call) return call.input;
  for (const block of result.raw_content_blocks ?? []) {
    if (block.type === 'tool_use' && block.name === toolName && block.input) return block.input;
  }
  return null;
}

/**
 * Above this the previous attempt is NOT echoed back into the repair turn.
 *
 * The old code truncated the echo to 2000 chars and then asked for a complete
 * document — so the model saw its own output ending mid-block and "corrected"
 * the truncation. Showing nothing and naming the error is the honest version.
 */
const MAX_ECHO_CHARS = 12_000;

/**
 * Structured creation is deterministic-ish but not greedy. Explicit here rather
 * than left to `getGenerationConfig`, whose catch-all is 0.35 and whose
 * `doc_generation`/`board_generation` rows do not exist — the artifact call
 * sites have run at 0.4 since they were written.
 */
const DEFAULT_TEMPERATURE = 0.4;

/**
 * A validated object, via a forced tool call.
 *
 * Background: artifact generators used to prompt for JSON and parse whatever
 * came back. When the model omitted a required field the parse failed, the
 * generator returned null, and the turn degraded into free prose — which then
 * became the input of the NEXT artifact. Prompting alone cannot prevent that.
 *
 * A forced tool call (`tools` + `tool_choice: 'required'`) rather than the SDK's
 * `generateObject`, for one reason that matters: `validate` is a SEMANTIC gate,
 * not a schema check. The real failure mode at the call sites is a
 * schema-perfect object whose contents are wrong for the context — a deck whose
 * slides are empty, an editor operation the canvas cannot perform. The repair
 * turn quotes that concrete complaint back to the model at temperature 0, which
 * `Output.object()` has no slot for and `experimental_repairText` cannot do
 * either: reviewed 16.08.2026 against ai@7.0.58, its contract is `({text,
 * error}) => Promise<string | null>` — it repairs raw text so the JSON parse
 * succeeds and never sees a well-formed wrong answer, and it cannot take
 * another model turn. `generateObject` is itself marked deprecated there.
 *
 * ── One validator, two transports ───────────────────────────────────────────
 * The tool call and the text answer are TRANSPORTS of the same payload; they
 * differ only in how the candidate object is obtained. Both therefore run
 * through the caller's `validate`.
 *
 * This used to be two paths — `validate` for the tool call and a separate
 * `parseText` for prose — and they drifted, in both directions that matter:
 *  - the text path returned a bare `null`, so a rejection there was reported as
 *    "no tool call in the answer" and the repair turn never learned the actual
 *    field error. A PDF generation died in production this way — the model sent
 *    `caption: null` twice and was never told;
 *  - the presentation generator's `validate` rejects decks with EMPTY SLIDES,
 *    but its `parseText` was the bare parser — so whenever the provider answered
 *    with prose (the common case on the model this ran on) the quality gate was
 *    silently skipped and the empty deck shipped.
 */
/**
 * Turns the raw argument text into the object so far. `parsePartialJson` is
 * async and the chunks arrive faster than it resolves, so only the latest text
 * may report — an older parse finishing late would roll the draft back.
 */
function partialHooks(onPartial: AiObjectCall<unknown>['onPartial']): ChainHooks {
  if (!onPartial) return {};
  let latest = 0;
  return {
    onToolInputText: (text) => {
      const seq = ++latest;
      void parsePartialJson(text).then(({ value, state }) => {
        if (seq !== latest) return;
        if (state !== 'successful-parse' && state !== 'repaired-parse') return;
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
        onPartial(value as Record<string, unknown>);
      });
    },
  };
}

export async function aiObject<T>(call: AiObjectCall<T>): Promise<StructuredResult<T>> {
  const attempts = call.attempts ?? 2;
  const label = call.label ?? call.toolName;
  const tool: Tool = {
    name: call.toolName,
    description: call.toolDescription,
    input_schema: call.schema,
  };
  const opening: AIRequestData['messages'] = call.messages ?? [
    { role: 'user', content: call.prompt ?? '' },
  ];
  const hooks = partialHooks(call.onPartial);

  let lastError = '';
  let lastRaw = '';
  let lastProviderError: AiProviderError | null = null;
  /** Best structure recovered from a CUT-OFF answer, used only if every attempt
   *  was cut off (see the return at the bottom). */
  let truncatedFallback: T | null = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (call.signal?.aborted) break;
    const isRepair = attempt > 1 && lastError !== '';
    const messages: AIRequestData['messages'] = isRepair
      ? [
          ...opening,
          // Echo the rejected attempt so the model corrects rather than
          // rewrites — but only when it fits whole (see MAX_ECHO_CHARS).
          ...(lastRaw && lastRaw.length <= MAX_ECHO_CHARS
            ? [{ role: 'assistant' as const, content: lastRaw }]
            : []),
          {
            role: 'user' as const,
            content:
              `Deine Ausgabe war ungültig: ${lastError}\n\n` +
              `Gib sie korrigiert und VOLLSTÄNDIG erneut über das Tool ${call.toolName} aus. ` +
              'Lass kein Pflichtfeld weg und kürze den Inhalt nicht.',
          },
        ]
      : opening;

    try {
      lastProviderError = null;
      const result = await runWithFallback(
        {
          ...call,
          messages,
          // A repair runs deterministically — creativity already failed once.
          temperature: isRepair ? 0 : (call.temperature ?? DEFAULT_TEMPERATURE),
        },
        { tools: [tool], tool_choice: 'required' },
        hooks
      );

      const toolInput = extractToolInput(result, call.toolName);
      const transport = toolInput != null ? 'tool call' : 'text';
      const candidates =
        toolInput != null ? [toolInput] : jsonCandidatesFromText(result.content ?? '');

      // The provider ran out of output budget mid-structure. What comes back is
      // a TORSO, and the lax parsers normalize rather than reject — they drop
      // the malformed tail and hand back what parsed, which then ships as a
      // deck missing its last slides or a document missing its second half.
      // Live on 03.08.2026: 4096 tokens exhausted, "recovered from text",
      // success reported. Treat it as a rejection so the repair turn happens.
      //
      // `stop_reason === 'length'` misses one shape of the same failure: with
      // `tool_choice: 'required'` (always set above), a provider that cuts the
      // tool call's argument JSON off mid-stream can still report a "tool call"
      // finish reason (mapped to stop_reason 'tool_use', see adapterUtils.ts) —
      // the SDK just can't parse the truncated arguments, so `toolInput` is null
      // AND there's no text to fall back to (`candidates` empty). That reads as
      // "no tool call, no JSON" and hit the generic unhelpful error instead of
      // the repair-then-torso path below. Live on 06.08.2026: board_generation,
      // stop_reason=tool_use.
      //
      // Gated on stop_reason === 'tool_use' specifically (not just "no
      // candidates"), so a model that genuinely ignored the tool and wrote
      // unrelated prose — a real rejection, not a truncation — still falls
      // through to the generic error a few lines down instead of being mistaken
      // for a cut-off tool call.
      const noToolDespiteForced =
        toolInput == null && candidates.length === 0 && result.stop_reason === 'tool_use';
      const truncated = result.stop_reason === 'length' || noToolDespiteForced;

      let rejection = '';
      let rejected = '';
      for (const candidate of candidates) {
        const validated = call.validate(candidate, attempt, attempts);
        if (validated.ok) {
          if (truncated) {
            // Keep it as a last resort — see the fallback return below. Half a
            // document the user can finish beats no document at all, but only
            // after the repair attempt had its chance.
            if (!truncatedFallback) truncatedFallback = validated.value;
            log.warn(
              `[${label}] attempt ${attempt}: structure parsed but the answer was CUT OFF ` +
                `(stop_reason=length) — retrying for a complete one`
            );
            break;
          }
          if (toolInput == null) {
            log.info(`[${label}] attempt ${attempt}: no tool call, recovered from text`);
          }
          // A confirm that throws objects to nothing: its own request failing
          // must not cost the caller a value `validate` already accepted.
          const objection = call.confirm
            ? await call.confirm(validated.value, attempt, attempts).catch((e: unknown) => {
                log.warn(`[${label}] attempt ${attempt}: confirm threw, passing: ${String(e)}`);
                return null;
              })
            : null;
          if (objection) {
            rejection = objection;
            rejected = JSON.stringify(candidate);
            break;
          }
          return { ok: true, data: validated.value };
        }
        // Report the FIRST candidate that parsed: with prose around the JSON the
        // bare body fails to parse and the fenced block is the real answer.
        if (!rejection) {
          rejection = validated.error;
          rejected = JSON.stringify(candidate);
        }
      }

      if (truncated) {
        // Echoing a cut-off draft back would make the model "correct" the cut
        // (see MAX_ECHO_CHARS); naming the cause and asking for less is what
        // actually fits inside the budget.
        lastError =
          'Die Ausgabe wurde abgeschnitten (Token-Limit erreicht) und war deshalb unvollständig';
        lastRaw = '';
        continue;
      }

      if (rejection) {
        lastError = rejection;
        lastRaw = rejected;
        log.warn(
          `[${label}] attempt ${attempt} rejected (${transport}): ${lastError}\n` +
            `  raw: ${rejected.slice(0, 600)}`
        );
        continue;
      }

      lastError = 'Kein Tool-Aufruf und kein verwertbares JSON in der Antwort';
      lastRaw = '';
      log.warn(
        `[${label}] attempt ${attempt}: ${lastError} (stop_reason=${result.stop_reason ?? 'unknown'})`
      );
    } catch (e) {
      // The whole provider chain is spent — `runWithFallback` throws where
      // der Umschlag `{success: false}` antwortete. Another attempt may
      // still find a provider that has recovered.
      lastError = e instanceof Error ? e.message : String(e);
      if (e instanceof AiProviderError) lastProviderError = e;
      log.error(`[${label}] attempt ${attempt} threw: ${lastError}`);
    }
  }

  // Every attempt was cut off, but one of them parsed. Ship it: half a document
  // the person can finish beats none at all — the same call `createPdfDocument`
  // already makes for its own repair round ("deliver the file and disclose the
  // problem"). The WARN above is what makes it findable afterwards.
  if (truncatedFallback) {
    log.warn(`[${label}] all attempts were cut off — using the last complete-parsing torso`);
    return { ok: true, data: truncatedFallback };
  }

  return {
    ok: false,
    error: lastError || 'unbekannter Fehler',
    ...(lastProviderError && { cause: lastProviderError }),
  };
}

export interface AiToolsCall extends AiCall {
  tools: Tool[];
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'tool'; name: string };
}

/**
 * Real tool calling: the model may or may not call, and the caller decides what
 * to do with the calls.
 *
 * Returns the result unwrapped-as-is rather than a re-shaped object.
 * `raw_content_blocks` exists only because the envelope re-packed the SDK's
 * output, and every consumer then had to un-pack it again.
 */
export function aiTools(call: AiToolsCall): Promise<AiResult> {
  return runWithFallback(call, {
    tools: call.tools,
    ...(call.toolChoice != null && { tool_choice: call.toolChoice }),
  });
}
