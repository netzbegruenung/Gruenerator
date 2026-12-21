/**
 * Chat-Modelle: der Modellwähler (`AVAILABLE_MODELS`), die Kontextfenster je
 * Wähler-ID und die Ketten des agentischen Loops. Gebaut wird jedes Modell in
 * services/ai/providers.ts (`getModel`).
 */

import {
  TIER_ROUTES,
  TIER_VARIANTS,
  routeForPrimary,
  tierVariantLaneId,
  type ModelRef,
  type TierWithVariants,
} from '@gruenerator/core/models';

import { env } from '../../../config/env.js';
import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_SPEED,
  GEMMA_31B_ON_MELIOUS_SPEED_CONTEXT_WINDOW,
  GEMMA_31B_PRIMARY,
} from '../../../services/ai/gemmaHosts.js';
import { isVisionCapable } from '../../../services/ai/modelDiscovery.js';
import { demoteSlow } from '../../../services/ai/modelHealth.js';
import {
  GREENPT_GEMMA,
  GREENPT_MISTRAL_MEDIUM,
  HETZNER_BIENENELFE,
  MISTRAL_SMALL,
  PANDA_FALLBACK,
} from '../../../services/ai/models.js';
import { isProviderConfigured } from '../../../services/ai/providerInstances.js';
import { getModel as getModelFromFactory } from '../../../services/ai/providers.js';
import { BALANCED_ROUTE, ULTRA_ROUTE } from '../../../services/ai/tierRoutes.js';

import {
  AVOID_AS_SYNTH,
  mayWriteAnswer,
  LOOP_SYNTH_PRIMARY,
  loopStages,
  UNIFIED_LANE_FALLBACKS,
  LOOP_SYNTH_FALLBACK,
  UNIFIED_GEMMA_CHAIN,
} from './autoPolicy.js';

import type { RouteOptions } from '../../../services/ai/providerInstances.js';
import type { ProviderName } from '../../../services/ai/providers.js';
import type { LanguageModel } from 'ai';

/**
 * Wohin ein Zug mit Bildern geht, wenn die gewählte Lane keine Bilder kann —
 * seit dem 07.10.2026 nur noch Panda und Agent-Configs mit fremden Modellen,
 * jede Antwort-Lane sieht selbst (Messung in modelDiscovery.ts).
 *
 * Gemma 4 31B auf dem Primär-Host — seit 12.10.2026 anstelle von Mistral
 * Medium 3.5 (Kosten); Mistral Large 4 sieht nicht (modelDiscovery.ts).
 */
export const VISION_MODEL = {
  provider: GEMMA_31B_PRIMARY.provider,
  model: env.VISION_DEFAULT_MODEL || GEMMA_31B_PRIMARY.model,
};

export { getIntermediateModel } from '../../../services/ai/providers.js';
export { intermediateLane } from '../../../services/ai/intermediateLanes.js';

export { isVisionCapable };

/**
 * Available models that can be selected by the user.
 *
 * Nur noch eine Bauform: `single`, auf ein Provider/Modell-Paar gepinnt. Die
 * zweite (`overflow`) ist am 29.08.2026 mit ihrem Host gegangen — die
 * Begründung steht bei `ModelConfigSingle` unten, damit sie nicht zweimal
 * gepflegt werden muss.
 */
export type Provider = 'mistral' | 'litellm' | 'melious' | 'greenpt' | 'cortecs' | 'hetzner';

export interface ModelConfigSingle {
  kind: 'single';
  provider: Provider;
  model: string;
  contextWindow: number;
  /**
   * Optional first-token-timeout fallback (single-step). For Mistral lanes
   * this is typically a Gemma/GPT-OSS overflow lane so a hung Mistral
   * upstream still produces an answer for the user.
   */
  fallback?: string;
}

/**
 * Es gab bis zum 29.08.2026 eine zweite Bauform, `ModelConfigOverflow`: ein
 * Verdigado-Primär mit einem Überlauf, dazwischen der Verdigado-Slot
 * (`services/providers/verdigadoSlot.ts`), weil dieser eine Host genau EINEN
 * Inferenz-Slot hatte. Sie ist mit dem Host weg — `kind` bleibt trotzdem
 * stehen, damit die Unterscheidung wieder auftauchen kann, ohne dass jede
 * Konfiguration umgeschrieben werden muss.
 */
export type ModelConfig = ModelConfigSingle;

/**
 * Context windows below are MEASURED, not copied from datasheets (2026-07-26).
 *
 * Probe: POST an oversized prompt and read the limit back. Mistral answers
 * `too large for model with 262144 maximum context length` — a clean 400 before
 * any tokens are billed. The self-hosted Verdigado lanes do NOT: at ~350k input
 * they returned HTTP 200 with `prompt_tokens: 65538`, i.e. Ollama **silently
 * truncated** the prompt and answered over the fragment. A too-high number there
 * costs no error, it costs context — so those lanes stay at the largest size
 * verified end-to-end (120k, needle retrieved, 32s cold / 3.6s warm).
 */
const CTX_FULL = 262_144;
/**
 * „Klein" — die kleine Antwort-Lane.
 *
 * Seit 07.11.2026 Gemma 4 31B über Melious' `:eco`-Flavor (berget/SE, siehe
 * gemmaHosts.ts). Bis dahin `mistral-small-3.2-24b` auf Cortecs, davor bis
 * 29.08.2026 gpt-oss 120B (#3064). Der Wechsel kam mit dem Abbau des
 * Split-Modus: in der Werkzeug-Probe vom 07.11.2026 (zwölf Aufträge, je acht
 * Läufe, `tool_choice: auto`) rief Mistral Small 3.2 auf „ausführlicher" in
 * 0 von 8 Läufen das Bearbeitungswerkzeug und kam auf 80/88. `:eco` kam auf
 * 88/88 wie `:balanced`, p50 734 ms, p90 2,7 s. Damit läuft Klein unified wie
 * Mittel (`isUnifiedGemma`), mit derselben Ausweichkette dahinter.
 *
 * Fenster 128k wie die übrigen Gemma-Lanes: Melious vermittelt `:eco` zwar bis
 * ~198k an berget, aber Budgets und Fristen sind gegen 128k bemessen
 * (Begründung bei GEMMA_31B_ON_CORTECS). Grosse Bodies gehen auf dem Draht an
 * `:speed` (`meliousGoesWide`). Ausweich wie bei Mittel: dieselben Gewichte bei
 * Cortecs.
 */
// Die Route „Eco" aus services/ai/tierRoutes.ts.
// Fenster und Stream-Ausweich (Cortecs) stehen an der Route; der Ausweich wird
// unten für alle Stufen gemeinsam eingetragen (`laneIdFor`).
const SMALL_ANSWER_LANE: ModelConfigSingle = {
  kind: 'single',
  provider: TIER_ROUTES['gruenerator-small'].provider,
  model: TIER_ROUTES['gruenerator-small'].model,
  contextWindow: TIER_ROUTES['gruenerator-small'].contextWindow,
};

/**
 * Gemma 4 — one host per lane. NOT an overflow lane, deliberately.
 *
 * It used to be Verdigado-primary with an overflow host, the way GPT-OSS
 * still is. Measured 2026-07-31, same prompt on both hosts:
 *
 *   gemma4-31b (former primary)  ~76 tok/s, 0.4s to first token, 4.0s done, NO thinking
 *   litellm/verdigado-think      23-34 tok/s, 20s to first token, 38s done
 *
 * The gap is not only throughput. Verdigado's Gemma thinks before every answer
 * and no flag stops it — `think:false`, `enable_thinking:false` and
 * `reasoning_effort:'none'` were each probed and each ignored on that host, so
 * roughly two thirds of the output budget goes into a reasoning block.
 *
 * Four places in this codebase were already routing around the slow lane
 * (AVOID_AS_SYNTH, the agentic respond rewrite, runJudge's model note,
 * providerSelector's comment) rather than changing it. This is the change
 * those workarounds were compensating for.
 *
 * Verdigado serves no part of this lane any more — not as primary, and since
 * 19.08.2026 not as failover either (see the fallback note below). Seit dem
 * 29.08.2026 bedient es überhaupt keine Lane mehr, und die Überlauf-Bauform
 * samt Slot, gegen die dieser Absatz argumentierte, gibt es nicht mehr.
 */
const GEMMA_4_MELIOUS: ModelConfigSingle = {
  kind: 'single',
  provider: GEMMA_31B_ON_MELIOUS.provider,
  model: GEMMA_31B_ON_MELIOUS.model,
  contextWindow: GEMMA_31B_ON_MELIOUS.contextWindow,
  // Der Ausweichhost war bis 19.08.2026 `gemma-4-verdigado` — dieselben
  // Gewichte, aber der teuerste denkbare Ausweg: 20s bis zum ersten Token,
  // Denken nicht abschaltbar, und vor allem EIN einziger Inferenz-Slot, den
  // sich der Ausweg mit den GPT-OSS-Lanes und (bis zum selben Tag) mit dem
  // Monitor teilte. Genau diese Verkettung ist am 19.08.2026 sichtbar
  // geworden: der Primär hustete, der Ausweg fand keinen freien Slot, und der Zug
  // starb an BEIDEN Lanes mit „Antwort konnte nicht generiert werden".
  //
  // Seit 21.08.2026 weicht die Lane auf DIESELBEN Gewichte bei einem anderen
  // Vertragspartner aus: das dichte 31B über Cortecs. Was das löst und was es
  // kostet, steht bei GEMMA_4_31B_CORTECS. Drei Dinge, die der Ausweg dadurch
  // erfüllt und die vorherigen nicht:
  //   - kein Qualitätsgefälle. Der Ausweg schreibt dem Nutzer Prosa; ein
  //     kleineres oder unbelegtes Modell verschiebt den Fehler dorthin, wo
  //     niemand ihn misst.
  //   - kein Slot, der belegt sein kann — der Ausweg hängt nicht mehr an
  //     derselben Engstelle wie die Lane, die ihn braucht.
  //   - jede Seite trägt ihr EIGENES Kontextfenster. Früher erbte der Sibling
  //     nur provider/model: der Prompt wurde gegen 262k bemessen und
  //     lief auf Verdigados 120k in eine stille Kürzung.
  //
  // Dieser dritte Punkt stand hier bis zum 25.08.2026 als „beide Seiten
  // CTX_FULL" und war damit eine Beruhigung, die sich selbst überholt hat: seit
  // dem gemessenen Kontextfenster des Cortecs-Endpunkts (128k, siehe
  // GEMMA_31B_ON_CORTECS) sind die beiden Seiten NICHT mehr gleich gross. Der
  // Mechanismus ist deshalb nicht kosmetisch, sondern tragend — jede
  // Konfiguration zieht ihr Fenster aus ihrem eigenen Host-Deskriptor.
  //
  // `ResolvedModelTuple.sibling` führt sein Fenster seit #4198 mit: ist es
  // kleiner als das des Primärs, kürzt `messagesForLane` den Verlauf für den
  // Ausweich neu. Für diese Lane sind beide Seiten 128k — Melious'
  // Standardweg nimmt nur ~45k, grössere Züge tauscht `meliousWireModel` auf
  // `:speed`.
  //
  // `streamWithFallback` ist single-step by design — der eigene Fallback des
  // Ausweichs greift auf DIESEM Weg also nicht.
  fallback: GEMMA_31B_ON_CORTECS.laneId,
};

/**
 * Das dichte Gemma 4 31B über Cortecs — der Ausweichweg der Gemma-Antwortlane.
 *
 * Der Registry-Name sagt `gemma-4-26b` und meint es nicht mehr. Er bleibt
 * trotzdem stehen: F1 (CLAUDE.md), er steckt in persistierten Thread-Zuständen
 * und wird nicht umbenannt. Was er BEDEUTET, steht hier.
 *
 * Die Lane braucht nichts aus dem Mistral-Regelwerk (Kontextfenster,
 * Fallback-Ketten): sie schreibt Prosa über Material, das schon im Kontext
 * steht, und ruft keine eigenen Werkzeuge auf.
 *
 * ── WEG VOM 26B, 21.08.2026 ──
 *
 * Diese Lane fuhr `gemma-4-26b-a4b-it`, erst direkt auf Scaleway, dann über
 * Cortecs. Über Cortecs hatte diese Modell-ID genau EINEN brauchbaren
 * Unterauftragnehmer, und der verschwand an diesem Tag binnen einer Stunde aus
 * dem Katalog — derselbe Aufruf, der um 15:52 lief, antwortete um 16:31 mit
 * `No endpoint passed quantization_filter. Details: {scaleway: Provider not in
 * allowed providers}, {aki: Endpoint uses quantization}`. Der zweite Endpunkt
 * war quantisiert und fiel durch den Standardfilter.
 *
 * ── UND WARUM NICHT GREENPT, obwohl es der naheliegende Hafen wäre ──
 *
 * GreenPTs `gemma4` war der erste Ersatz und ist es nach einem halben Tag nicht
 * mehr. Zwei Gründe, beide betreffen ausgerechnet den Ausweichfall:
 *
 *  1. **Es DENKT IMMER**, rund 5.400 Zeichen, und kein Flag schaltet es ab —
 *     `enable_thinking:false`, `think:false` und `reasoning_effort:'none'`
 *     wurden alle drei geprobt, alle drei angenommen und ignoriert
 *     (nachgemessen 21.08.2026). Live gemessen auf dieser Lane: 4956 ms
 *     gesamt, davon 4615 ms bis zum ersten Token. Der Ausweg springt ein, wenn
 *     der Primär schon Zeit verbrannt hat; er darf nicht der langsamere sein.
 *  2. **Welche Gewichte es trägt, ist unbelegt** — siehe den Doc-Block bei
 *     GEMMA_4_GREENPT. Ein stilles Qualitätsgefälle ist auf einer Lane, die
 *     dem Nutzer Prosa schreibt, teuer und unsichtbar zugleich.
 *
 * Das dichte 31B über Cortecs hat keinen der beiden Nachteile: dieselben
 * Gewichte wie der Primär (also gar kein Gefälle) und es denkt von sich aus
 * nicht (gemessen 21.08.2026: 420 Zeichen Inhalt, 0 Zeichen Denken, ohne jeden
 * Parameter) — anschalten lässt es sich über
 * `chat_template_kwargs.enable_thinking`, siehe openAiReasoningStream.ts.
 *
 * Die dritte Begründung — „es liegt bei ZWEI Endpunkten (infercom, berget)
 * statt bei einem" — stand hier, wurde am 25.08.2026 gestrichen und gilt seit
 * dem 29.08.2026 wieder: berget ist im Katalog und über `allowed_providers`
 * erzwingbar, auch ohne `allow_quantization`. Die Messung steht in
 * services/ai/gemmaHosts.ts, zusammen mit der Lehre daraus. Die Reserve dieser
 * Lane bleibt der Melious-Ausweich — nicht weil Cortecs nur einen Endpunkt
 * hätte, sondern weil Melious ein anderer VERTRAGSPARTNER ist. Dieselben
 * Gewichte fahren seit dem 25.08.2026 auch `heavy` und `pruefung` in
 * services/ai/intermediateLanes.ts — dort steht die Messreihe (TTFT 1122 ms,
 * 210,7 tok/s).
 *
 * KEIN Denk-Pin für dieses Modell — aber nicht aus dem Grund, der hier bis zum
 * 25.08.2026 stand. Live nachgemessen nimmt infercom `reasoning_effort` in den
 * gradierten Stufen an und IGNORIERT es; abgelehnt (HTTP 400) wird nur `none`.
 * Ein Pin wäre also wirkungslos oder ein Fehler. Der Hebel, der wirkt, heisst
 * `chat_template_kwargs.enable_thinking` und sitzt im Denk-Strom
 * (services/ai/openAiReasoningStream.ts) — Messreihe dort.
 *
 * PREIS, bewusst angenommen: Cortecs ist VORAUSBEZAHLT. Ein leeres Guthaben
 * antwortet mit HTTP 401 wie ein fehlender Schlüssel — dann fällt der Ausweg
 * aus, und zwar unabhängig davon, warum der Primär ausfiel. Der Schalter
 * dagegen ist Auto-Top-up im Cortecs-Konto, nicht Code.
 *
 * Failover dieses Eintrags ist die Gemma-Familie auf Melious. Auf dem Weg über
 * `streamWithFallback` greift das nicht (single-step by design) — es zählt,
 * wenn jemand `gemma-4-26b` direkt auflöst.
 */
const GEMMA_4_31B_CORTECS: ModelConfigSingle = {
  kind: 'single',
  provider: GEMMA_31B_ON_CORTECS.provider,
  model: GEMMA_31B_ON_CORTECS.model,
  // Das kleinere der beiden Fenster, und das ist der Preis des Hosts: der
  // Ausweich trägt 128k wie dieser Endpunkt; die Gewichte trügen mehr. Wer hier CTX_FULL
  // hinschreibt, bekommt keine Fehlermeldung, sondern eine stille Kürzung.
  contextWindow: GEMMA_31B_ON_CORTECS.contextWindow,
  fallback: GEMMA_31B_ON_MELIOUS.laneId,
};

/**
 * Die Gemma-Antwortlane — welcher der beiden Hosts sie schreibt, entscheidet
 * `services/ai/gemmaHosts.ts` und sonst nichts.
 *
 * Beide Konfigurationen oben bleiben registriert, weil beide Kennungen
 * auflösbar bleiben müssen (`gemma-melious`, `gemma-4-26b`) und weil jede die
 * Ausweichseite der anderen ist. Was hier ausgewählt wird, ist nur, welche von
 * beiden die Lane-Namen bedient, die der Chat tatsächlich benutzt.
 */
// Die Route „Balanced" aus services/ai/tierRoutes.ts (Primär = GEMMA_31B_PRIMARY).
// Der Stream-Ausweich bleibt der andere Gemma-Host, nicht `:speed`.
const GEMMA_ANSWER_LANE: ModelConfigSingle = {
  kind: 'single',
  provider: BALANCED_ROUTE.provider,
  model: BALANCED_ROUTE.model,
  contextWindow: BALANCED_ROUTE.contextWindow,
  // Der Ausweich ist der ANDERE Host (`streamFallback` der Route) — abgeleitet,
  // nicht behauptet, siehe `laneIdFor` unten.
};

/**
 * GreenPTs `gemma4`. Seit 21.08.2026 OHNE Aufrufer: es war der Ausweichweg der
 * Lane darüber, und die weicht jetzt auf das dichte 31B über Cortecs aus —
 * Begründung bei GEMMA_4_31B_CORTECS. Der Eintrag bleibt registriert, damit die
 * Kennung auflösbar bleibt, ist aber kein Pfad mehr, den irgendetwas von selbst
 * nimmt.
 *
 * Welche Gewichte das sind, ist UNBELEGT: diese Stelle behauptete „the SAME 26B
 * model", `scripts/probeGreenptImpact.ts` ordnet dieselbe ID unserer dichten 31B
 * zu. GreenPT nennt keine Parameterzahl, und aus dem Namen folgt keine. Genau
 * diese Unschärfe ist einer der zwei Gründe, warum es den Ausweichweg verlor.
 *
 * Not in the user-facing catalog and not an auto-policy target: picking it
 * deliberately would opt into a behaviour nobody wants as a default. Measured 31.07.2026, three runs against
 * this endpoint: 207 tok/s and 7.3s end to end — fast — but it ALWAYS thinks,
 * ~5,400 characters of it, and no flag stops that. `enable_thinking:false`,
 * `think:false` and `reasoning_effort:'none'` were each probed here: accepted
 * and ignored (5,337 chars with the flag, 5,282 without). `greenptThinkingFetch`
 * sends them anyway; here that is documented as known residue, not as a working
 * switch.
 *
 * The practical consequence is why this is the failover and not the primary:
 * with a small output budget the entire allowance goes into the invisible
 * reasoning block and `content` comes back EMPTY (3/3 runs at max_tokens 700).
 * Our answer paths carry no output cap since #2002, so the case is out of reach
 * today — but re-introducing one on this lane would resurrect it, which is what
 * this note is for.
 */
const GEMMA_4_GREENPT: ModelConfigSingle = {
  kind: 'single',
  provider: 'greenpt',
  model: GREENPT_GEMMA.model,
  contextWindow: CTX_FULL,
};

export const AVAILABLE_MODELS: Record<string, ModelConfig> = {
  // 'mistral' is intentionally absent — it uses agent defaults (like 'auto')
  // Die ID bleibt (Auto-Policy, gespeicherte Auswahl); seit 12.10.2026 Large 4,
  // seit 19.12.2026 die Route Ultra (Mistral 5 Flash). Das Fenster bleibt
  // CTX_FULL, wie es für Large 4 stand — Flash trägt laut `/v1/models` 1M,
  // aber `gruenerator-ultra` ist die Lane, die das ausspielt.
  'mistral-medium-3.5': {
    kind: 'single',
    provider: ULTRA_ROUTE.provider,
    model: ULTRA_ROUTE.model,
    contextWindow: CTX_FULL,
    fallback: 'gruenerator-medium',
  },
  // Legacy ID — repointed to the Ultra route (was Large 4 until 19.12.2026)
  'mistral-large': {
    kind: 'single',
    provider: ULTRA_ROUTE.provider,
    model: ULTRA_ROUTE.model,
    contextWindow: CTX_FULL,
  },
  melious: {
    kind: 'single',
    provider: 'melious',
    model: GEMMA_31B_ON_MELIOUS.model,
    // Gemessen, nicht CTX_FULL — siehe GEMMA_31B_ON_MELIOUS. Ein gegen 262k
    // bemessener Prompt bekam hier einen 400.
    contextWindow: GEMMA_31B_ON_MELIOUS.contextWindow,
  },
  // Backend-only lane and, since 03.08.2026, no longer an auto-policy target
  // (its auto-policy role moved to `gemma-4-26b`, which was itself folded into
  // `gemma-litellm` on 07.08.2026 — see autoPolicy.ts). It stays registered
  // because it is still the model the intermediate stages and the loop
  // PLANNER used to run on (DOCS_AI_MODELS / BOARD_AI_MODELS),
  // and because an id that has been persisted in threads must keep resolving.
  // Not in the model picker either (that is driven by MODEL_OPTIONS in
  // @gruenerator/core/models).
  'mistral-small-4': {
    kind: 'single',
    provider: 'mistral',
    model: MISTRAL_SMALL.model,
    contextWindow: CTX_FULL,
    fallback: 'gruenerator-small',
  },
  // This USER-SELECTABLE lane stays off by default (catalog `offByDefault`), so
  // nothing picks it as an answer model unless asked for by id. The greenpt
  // PROVIDER is no longer unused though: from 13.08.2026 to 29.09.2026 the loop
  // planner ran there, without going through this entry.
  greenpt: {
    kind: 'single',
    provider: 'greenpt',
    model: GREENPT_MISTRAL_MEDIUM.model,
    contextWindow: CTX_FULL,
  },

  // Der Name lügt seit 21.08.2026 und bleibt trotzdem: F0/F1 — er steckt in
  // persistierten Thread-Zuständen. Dahinter liegt das DICHTE 31B über Cortecs,
  // siehe GEMMA_4_31B_CORTECS. Kein Auto-Policy-Ziel mehr (in `gemma-litellm`
  // gefaltet am 07.08.2026 — siehe autoPolicy.ts), backend-only wie
  // `mistral-small-4`: nicht in MODEL_OPTIONS, also greift es niemand von Hand.
  // Seit dem 25.08.2026 ist es nicht mehr bloss ein Ausweich-Zeiger: dieselbe
  // Konfiguration bedient über GEMMA_ANSWER_LANE auch `gruenerator-medium`
  // (samt seinen Alt-Kennungen, siehe LEGACY_MODEL_ALIASES). Der Ausweich-Zeiger
  // zeigt jetzt andersherum — von hier auf `gemma-melious`.
  'gemma-4-26b': GEMMA_4_31B_CORTECS,
  // Ohne Aufrufer seit 21.08.2026 — siehe GEMMA_4_GREENPT.
  'gemma-4-greenpt': GEMMA_4_GREENPT,
};

/**
 * Die drei Größen-Lanes des Modellwählers (`MODEL_OPTIONS` in
 * @gruenerator/core/models) — dieselben Kennungen, die der OpenAI-kompatible
 * Endpunkt den Erweiterungen anbietet (`GATEWAY_LANES` in
 * services/ai/modelGateway.ts).
 *
 * Geteilt ist der NAME, nicht der Upstream: hier hängt `gruenerator-medium` an
 * der Konfiguration, die der Chat-Stack für dieselbe Größe schon fährt — mit Fallback-Kette und Reasoning. Genau
 * dafür gibt es einen Lane-Namen: er lässt sich je Oberfläche umhängen, ohne
 * dass ein ausgeliefertes Bundle davon weiß.
 */
AVAILABLE_MODELS['gruenerator-small'] = SMALL_ANSWER_LANE;
AVAILABLE_MODELS['gruenerator-medium'] = GEMMA_ANSWER_LANE;
// Die Route „Ultra" aus services/ai/tierRoutes.ts (Mistral 5 Flash, seit
// 18.12.2026; vorher ab 06.10.2026 Mistral Large 4). Der Ausweich bleibt
// Gemma: der Stream-Sibling ist einstufig, und nur ein anderer Anbieter fängt
// auch einen Mistral-weiten Ausfall ab. Er trägt 128k — `messagesForLane`
// kürzt für ihn neu.
AVAILABLE_MODELS['gruenerator-ultra'] = {
  kind: 'single',
  provider: ULTRA_ROUTE.provider,
  model: ULTRA_ROUTE.model,
  contextWindow: ULTRA_ROUTE.contextWindow,
};
// „Speed" (Hase), seit 18.12.2026: die Route „Speed" aus services/ai/tierRoutes.ts
// (Mistral 5 Nano, im Loop-Vergleich vom 17.12.2026 rund dreimal so schnell wie
// Gemma). Ausweich ist dort wie hier Gemma 4 `:speed`: im Einzeldurchlauf als
// Stream-Sibling unten, im Loop über `UNIFIED_LANE_FALLBACKS`.
AVAILABLE_MODELS['gruenerator-speed'] = {
  kind: 'single',
  provider: TIER_ROUTES['gruenerator-speed'].provider,
  model: TIER_ROUTES['gruenerator-speed'].model,
  contextWindow: TIER_ROUTES['gruenerator-speed'].contextWindow,
};
/** Nur Ausweich von Speed, nicht im Wähler: Gemma 4 `:speed`, dahinter Gemma bei Cortecs. */
AVAILABLE_MODELS['gemma-melious-speed'] = {
  kind: 'single',
  provider: GEMMA_31B_ON_MELIOUS_SPEED.provider,
  model: GEMMA_31B_ON_MELIOUS_SPEED.model,
  contextWindow: GEMMA_31B_ON_MELIOUS_SPEED_CONTEXT_WINDOW,
  fallback: GEMMA_31B_ALTERNATE.laneId,
};

/**
 * „Panda": DeepSeek v4.1 Flash auf Melious — die einzige Lane, die die
 * China-Sperre ausnimmt (`PANDA_LANE_MODEL` in services/ai/textModelPolicy.ts),
 * erreichbar nur über die Freischaltung in services/user/pandaEntitlement.ts.
 *
 * Fenster `PANDA.contextWindow` (gemessen 22.10.2026, siehe dort). Bis dahin stand hier
 * `CTX_FULL` mit der Begründung, mehr hiesse dem Split-Loop mehr Material zu
 * erlauben als jeder anderen Lane — seit Ultra 1M trägt, gilt das nicht mehr,
 * und der Ausweich Ultra ist damit grösser als Panda selbst. Wer
 * `GREENPT_DEEPSEEK_CLEARED` umlegt, misst GreenPT vorher über 359k
 * (01.10.2026 das Grösste, was dort gemessen ist).
 *
 * Fallback Ultra: der Stream-Sibling greift, wenn DeepSeek vor dem ersten Token
 * scheitert. Die Zwischenstufe GreenPT hängt NICHT hier, sondern an
 * `MODEL_SIBLINGS` (services/ai/modelSiblings.ts) — `streamWithFallback` ist
 * bewusst einstufig.
 */
AVAILABLE_MODELS['gruenerator-panda'] = {
  kind: 'single',
  provider: TIER_ROUTES['gruenerator-panda'].provider,
  model: TIER_ROUTES['gruenerator-panda'].model,
  contextWindow: TIER_ROUTES['gruenerator-panda'].contextWindow,
};

/**
 * „Test": die Testroute für neue Modelle (nur Admins und Dev-Bypass, siehe
 * services/user/testLaneEntitlement.ts). Seit 19.12.2026 Bienenelfe 1 bei
 * Hetzner. Kann keine Bilder: im Einzeldurchlauf greift dann die Bild-Weiche
 * (`isVisionCapable`), im Loop liest `bild_ansehen`. Ausweich vor dem ersten
 * Token: Gemma, damit ein Ausfall als Ausweich im Log steht und nicht als Fehler.
 */
AVAILABLE_MODELS['gruenerator-test'] = {
  kind: 'single',
  provider: TIER_ROUTES['gruenerator-test'].provider,
  model: TIER_ROUTES['gruenerator-test'].model,
  contextWindow: TIER_ROUTES['gruenerator-test'].contextWindow,
};

AVAILABLE_MODELS['gemma-melious'] = GEMMA_4_MELIOUS;

/**
 * Die Kennung in `AVAILABLE_MODELS`, die dieses Ziel bedient. Die Stufen
 * (`TIER_ROUTES`) kommen zuerst, damit ein Ziel, das eine Stufe ist, unter
 * ihrem Namen gefunden wird.
 */
function laneIdFor(target: ModelRef): string {
  const ids = [...Object.keys(TIER_ROUTES), ...Object.keys(AVAILABLE_MODELS)];
  const id = ids.find((candidate) => {
    const config = AVAILABLE_MODELS[candidate];
    return config?.provider === target.provider && config.model === target.model;
  });
  if (!id) throw new Error(`no lane in AVAILABLE_MODELS serves ${target.provider}/${target.model}`);
  return id;
}

// Der Stream-Ausweich jeder Stufe kommt von ihrer Route: `streamFallback`, sonst
// die erste Stufe der Kette. Ein Modellwechsel an der Route nimmt ihn mit.
for (const [tierId, route] of Object.entries(TIER_ROUTES)) {
  const config = AVAILABLE_MODELS[tierId];
  const target = route.streamFallback ?? route.fallback[0];
  if (config && target) config.fallback = laneIdFor(target);
}

/**
 * Bienenelfe 1 (Aleph Alpha) bei Hetzner, fest — anders als `gruenerator-test`, dessen Modell mit
 * jedem Test wechselt. Wählbar für den Chatbot einer Website (`SITE_CHATBOT_MODEL_LANES`), nicht im
 * Modellwähler. Ausweich vor dem ersten Token: die Gemma-4-Route „Mittel".
 */
AVAILABLE_MODELS['hetzner-bienenelfe'] = {
  kind: 'single',
  provider: HETZNER_BIENENELFE.provider,
  model: HETZNER_BIENENELFE.model,
  contextWindow: HETZNER_BIENENELFE.contextWindow,
  fallback: 'gruenerator-medium',
};

/**
 * Die wählbaren Modelle einer Stufe (Einstellungen → KI-Modelle), jedes als
 * eigene Lane `<stufe>:<variante>`. Die Voreinstellung ist die Stufe selbst.
 * Im Einzeldurchlauf springt die Voreinstellung der Stufe ein, wenn sie bei
 * einem anderen Anbieter läuft, sonst deren eigener Ausweich — so fängt auch
 * eine Variante einen Ausfall ihres Anbieters ab.
 */
for (const [tierId, variants] of Object.entries(TIER_VARIANTS) as [
  TierWithVariants,
  (typeof TIER_VARIANTS)[TierWithVariants],
][]) {
  const tier = AVAILABLE_MODELS[tierId];
  for (const variant of variants.slice(1)) {
    AVAILABLE_MODELS[tierVariantLaneId(tierId, variant.id)] = {
      kind: 'single',
      provider: variant.provider,
      model: variant.model,
      contextWindow: variant.contextWindow,
      fallback:
        tier?.provider !== variant.provider ? tierId : (tier?.fallback ?? 'gruenerator-medium'),
    };
  }
}

/**
 * Alt-Kennungen (F0) → die Lane, deren Konfiguration sie heute bedienen. Sie
 * stecken in persistierten Thread-Zuständen, gespeicherten Modell-Einstellungen
 * und ausgelieferten Clients; sie werden tolerant weitergelesen, nicht mehr
 * angeboten. Ein Eintrag hier heisst: GENAU dieselbe Konfiguration wie das
 * Ziel. Wer einer Alt-Kennung ein eigenes Verhalten geben will, macht daraus
 * eine Zeile in `AVAILABLE_MODELS` (so `mistral-medium-3.5`: eigener
 * Ausweich, eigenes Fenster). Aufgelöst wird nur in `lookupModel`.
 */
export const LEGACY_MODEL_ALIASES: Readonly<Record<string, string>> = {
  // Gemma-Antwortlane. `gemma-litellm` war bis 18.12.2026 das Auto-Policy-Ziel;
  // Pixtral ist bei Mistral abgeschaltet (07.10.2026), die Bild-Lane ist Gemma 4;
  // `regolo` ist seit 30.09.2026 aus dem Produkt.
  'gemma-4': 'gruenerator-medium',
  'gemma-litellm': 'gruenerator-medium',
  'pixtral-large': 'gruenerator-medium',
  regolo: 'gruenerator-medium',
  // Klein. gpt-oss bedient seit 29.08.2026 keine Lane mehr (SMALL_ANSWER_LANE);
  // `litellm`/`gpt-oss-regolo` zeigten auf die Verdigado-Überlauflane.
  'gpt-oss': 'gruenerator-small',
  litellm: 'gruenerator-small',
  'gpt-oss-regolo': 'gruenerator-small',
  'gemma-regolo': 'gemma-melious',
  'mistral-medium': 'mistral-large',
};

/** The one lookup of a selector id — canonical or legacy alias. */
function lookupModel(modelId: string): ModelConfig | null {
  const id = LEGACY_MODEL_ALIASES[modelId] ?? modelId;
  return Object.hasOwn(AVAILABLE_MODELS, id) ? (AVAILABLE_MODELS[id] ?? null) : null;
}
// `gemma-4-verdigado` gab es hier bis 19.08.2026 als reines Failover-Ziel der
// Gemma-Lane. Es stand nie im User-Katalog, war nie ein Auto-Policy-Ziel und
// wurde nie persistiert (`streamWithFallback` behält die modelId des
// Primaries) — mit dem Ausweichwechsel auf `gemma-4-26b` hatte es keinen
// Aufrufer mehr. Seit dem 29.08.2026 bedient Verdigado gar keine Lane mehr:
// jedes Ziel dort ist stillgelegt, siehe services/ai/litellmRetired.ts.

/**
 * Get model configuration by user-facing model ID.
 * Returns null if model ID is not recognized.
 */
export function getModelConfig(modelId: string): ModelConfig | null {
  return lookupModel(modelId);
}

/**
 * Resolved tuple ready to feed into getModel() + streaming.
 *
 * `releaseSlot` stand hier bis zum 29.08.2026 und war der Griff, mit dem ein
 * Aufrufer den EINEN Verdigado-Inferenz-Slot wieder freigab. Mit dem Host ist
 * auch der Slot weg; jede Lane ist jetzt einseitig.
 */
export interface ResolvedModelTuple {
  provider: Provider;
  model: string;
  contextWindow: number;
  /** Single-step first-token-timeout fallback target, with its own window —
   *  a turn sized for the primary is re-pruned for it (#4198). */
  sibling?: { provider: Provider; model: string; contextWindow: number };
}

/**
 * Resolve a user-facing modelId to a concrete provider/model tuple.
 *
 * `requestId` wird nicht mehr gelesen — er identifizierte den Halter des
 * Verdigado-Slots. Der Parameter bleibt, weil ihn acht Aufrufer mitgeben und
 * eine Signaturänderung nichts verbessert.
 */
// Bleibt `async`, obwohl nichts mehr wartet: acht Aufrufer schreiben `await`,
// und die Slot-Reservierung, die das Warten nötig machte, ist weg.
export async function resolveModelTuple(
  modelId: string,
  _requestId: string
): Promise<ResolvedModelTuple | null> {
  const config = lookupModel(modelId);
  if (!config) return null;

  const result: ResolvedModelTuple = {
    provider: config.provider,
    model: config.model,
    contextWindow: config.contextWindow,
  };
  // Honor configured fallback (e.g. mistral-medium-3.5 → gruenerator-medium).
  if (config.fallback) {
    const sib = lookupModel(config.fallback);
    if (sib) {
      result.sibling = {
        provider: sib.provider,
        model: sib.model,
        contextWindow: sib.contextWindow,
      };
    }
  }
  return result;
}

/**
 * Default context window for Mistral agent defaults and unknown models.
 * Conservative enough to avoid overflow, generous enough for good responses.
 */
const DEFAULT_CONTEXT_WINDOW = 32768;

/**
 * Get context window size (in tokens) for a model.
 * Looks up AVAILABLE_MODELS first, then falls back to provider defaults.
 */
export function getContextWindow(
  modelId: string | null | undefined,
  // `anthropic` stammt aus dem Agent-Contract (agentProviderSchema), der eine
  // eigene Liste führt und den Bedrock-Rest noch kennt; der Rest ist
  // ProviderName. Vierte Kopie derselben Achse — siehe services/providers/types.ts.
  provider?: ProviderName | 'anthropic'
): number {
  const config = modelId ? lookupModel(modelId) : null;
  if (config) return config.contextWindow;
  // Panda's Ausweich steht bewusst nicht in AVAILABLE_MODELS (nie wählbar).
  if (modelId === PANDA_FALLBACK.model && provider === PANDA_FALLBACK.provider) {
    return PANDA_FALLBACK.contextWindow;
  }

  // Provider-level defaults for agent configs that use 'auto' or unnamed models
  if (provider === 'mistral') return CTX_FULL;
  // `litellm` wird nur noch als Name gelesen und bedient Cortecs
  // (services/ai/litellmRetired.ts) — es bekommt deshalb Cortecs' Fenster und
  // nicht mehr die gemessene Ollama-Decke, die es hier bis 29.08.2026 hatte.
  if (provider === 'litellm') return SMALL_ANSWER_LANE.contextWindow;
  if (provider === 'greenpt') return CTX_FULL;
  // NICHT CTX_FULL, obwohl die Gewichte mehr tragen: der Cortecs-Endpunkt
  // führt 128k (Katalog). Die Zahl steht bei GEMMA_31B_ON_CORTECS, damit ein
  // Host-Wechsel sie nicht hier vergisst.
  if (provider === 'cortecs') return GEMMA_31B_ON_CORTECS.contextWindow;
  if (provider === 'hetzner') return HETZNER_BIENENELFE.contextWindow;

  return DEFAULT_CONTEXT_WINDOW;
}

// Provider clients come from the ONE construction site — see
// services/ai/providerInstances.ts. This module used to build its own four
// singletons; they drifted from the worker path's copies in base-URL handling,
// failure modes and `fetch` wrappers, and the GreenPT thinking-disable wrapper
// had to be threaded into both by hand.
//
// `isProviderConfigured` is re-exported unchanged in meaning for `mistral`,
// and `greenpt`. For `litellm` it is now key-only: this copy also
// required LITELLM_BASE_URL, but that variable has a documented default, so
// demanding it reported "not configured" for a lane that would in fact work
// (and that the worker path used happily).
//
// Several modules import isProviderConfigured from here (boardAiService,
// notebookStreamCore, docs/aiController, presentationAiService,
// sheetAiService), so it is re-exported rather than every importer being
// repointed in the same change.
export { isProviderConfigured };

/**
 * Die Chat-Tür: dieselbe Fabrik wie `services/ai/providers.ts`, nur mit
 * `substituteMissingKey` — ein Chat-Zug, der auf einer anderen Lane antwortet,
 * schlägt einen 500. Bis 12/2026 war das eine zweite, eigene Fabrik; sie wich
 * NACH dem Kostenregel-Guard aus und buchte die Nutzung auf den Anbieter, der
 * gar nicht angerufen wurde.
 */
export function getModel(
  provider: string,
  modelId: string,
  options: RouteOptions = {}
): LanguageModel {
  return getModelFromFactory(provider, modelId, { ...options, substituteMissingKey: true });
}

/**
 * Gemma 4 31B on Melious, in any routing flavor (`:balanced`/`:speed`/`:eco`)
 * — the lanes that get
 * `UNIFIED_GEMMA_CHAIN` behind them. Cortecs' `gemma-4-31b-it`, GreenPT and the
 * DeepSeek/Panda lane run the loop without a chain (since the split mode went,
 * #5441, every lane runs the unified loop).
 */
const UNIFIED_GEMMA_NAME = /^gemma-4-31b(?::balanced|:speed|:eco)?$/;
export function isUnifiedGemma(provider: string, modelName: string): boolean {
  return provider === 'melious' && UNIFIED_GEMMA_NAME.test(modelName);
}

/** Melious' routing flavor; no suffix is `:balanced`. */
function meliousFlavor(modelName: string): string {
  return modelName.split(':')[1] ?? 'balanced';
}

/**
 * The lanes behind the selected one for a unified Gemma turn:
 * `UNIFIED_GEMMA_CHAIN` minus the selected stage — a Gemma stage counts as the
 * selected one when it has the same Melious flavor (same upstream). Empty for
 * every other lane (Mistral keeps its own repair path only).
 *
 * `wireModelName`: what the selected stage really sends (`meliousWireModel` turns
 * a large `:balanced` request into `:speed`). Went the primary out as `:speed`,
 * a `:speed` stage would repeat the same request on the same upstream and only
 * add another first-response deadline before Mistral.
 */
export function unifiedFallbackStages(
  provider: string,
  modelName: string,
  wireModelName: string | null = null
): (typeof UNIFIED_GEMMA_CHAIN)[number][] {
  if (!isUnifiedGemma(provider, modelName)) return [];
  return UNIFIED_GEMMA_CHAIN.filter(
    (stage) => !reachesSameMeliousUpstream(stage, modelName, wireModelName)
  );
}

/**
 * Ob `stage` dieselbe Melious-Gemma mit demselben Flavor ist, die der laufende
 * Versuch schon erreicht hat — logisch (`modelName`) oder auf dem Draht
 * (`wireModelName`, den `meliousWireModel` bei grossen Bodies auf `:speed`
 * setzt). Eine solche Stufe wiederholte dieselbe Anfrage am selben Upstream.
 */
function reachesSameMeliousUpstream(
  stage: { provider: string; model: string },
  modelName: string,
  wireModelName: string | null
): boolean {
  if (!isUnifiedGemma(stage.provider, stage.model)) return false;
  const sent = new Set([meliousFlavor(modelName), meliousFlavor(wireModelName ?? modelName)]);
  return sent.has(meliousFlavor(stage.model));
}

/** Eine Stufe einer Lane-Kette: WER sie ist, damit ein Stillstand die Stufe
 *  vermerkt, die wirklich lief, und die Instanz dazu. */
export interface LaneStage {
  provider: Provider;
  model: string;
  languageModel: LanguageModel;
}

/**
 * Die Instanz einer Ketten-Stufe — OHNE den stillen Tausch in `getModel`.
 *
 * Eine Kette hat ihre Ausweichziele selbst deklariert und schiebt zähe Stufen
 * selbst ans Ende (Vorbild `resolveIntermediateChain` in services/ai/providers.ts).
 * Liesse `getModel` hier `pickHealthyTarget` tauschen, liefe unter dem Namen
 * der Stufe ein anderes Modell, und der Vermerk beim Stillstand träfe die
 * falsche Lane.
 */
function stageModel(stage: { provider: Provider; model: string }): LaneStage {
  return {
    provider: stage.provider,
    model: stage.model,
    languageModel: getModel(stage.provider, stage.model, { acceptTarget: () => false }),
  };
}

/**
 * Welche Stufen die Loop-Kette einer Lane deklariert, in deklarierter Reihenfolge
 * und ohne Instanzen — die reine Hälfte von {@link resolveLoopLaneChain}, damit
 * der China-Wächter jede Lane prüfen kann, ohne Anbieter-Schlüssel zu brauchen.
 */
export function loopLaneTargets(
  provider: string,
  modelName: string,
  wireModelName: string | null = null
): { provider: Provider; model: string }[] {
  if (isUnifiedGemma(provider, modelName)) {
    return [
      { provider: 'melious', model: modelName },
      ...unifiedFallbackStages(provider, modelName, wireModelName),
    ];
  }
  // Eine Lane mit eigener Route fährt deren Kette (Ultra, Speed, Panda, Test);
  // Cortecs führt der Loop bewusst nicht (Entscheidung 05.11.2026, siehe
  // UNIFIED_GEMMA_CHAIN) — die Route nennt es für den Einzeldurchlauf und die
  // Fassade, der Loop überspringt die Stufe. Alle anderen (GreenPT, Cortecs,
  // Mistral Small) bekommen `UNIFIED_LANE_FALLBACKS`.
  const route = routeForPrimary(provider, modelName);
  const behind = route ? loopStages(route.fallback) : UNIFIED_LANE_FALLBACKS;
  return [{ provider: provider as Provider, model: modelName }, ...behind];
}

/**
 * Die ganze Lane-Kette eines Unified-Gemma-Zuges: die gewählte Stufe, dahinter
 * `unifiedFallbackStages`. Zähe Stufen rücken ans Ende, nicht hinaus — ein
 * zähes Modell antwortet langsam, nicht falsch, und ist alles zäh, läuft der
 * Zug trotzdem. Ein zäh vermerkter `:balanced` startet so auf `:speed`, dann
 * Mistral Large 4 — und nicht, wie bis 06.11.2026 über den stillen Tausch in
 * `getModel`, auf Cortecs, das diese Kette bewusst nicht führt.
 *
 * Jede andere Lane (Mistral, Panda, GreenPT, Cortecs) bekommt
 * `UNIFIED_LANE_FALLBACKS` dahinter, rückt aber nie nach hinten: sie ist eine
 * ausdrückliche Wahl, ein langsames Modell bleibt dieses Modell. Gewechselt wird
 * nur, wenn es vor jeder Ausgabe schweigt oder ablehnt.
 *
 * Panda bekommt davor seinen eigenen Ausweich (`PANDA_FALLBACK_MODEL`): wer die
 * chinesische Familie freigeschaltet gewählt hat, bleibt bei einem DeepSeek-
 * Ausfall in dieser Wahl. Gemma `:speed` bleibt dahinter als letzte Stufe.
 */
export function resolveLoopLaneChain(
  provider: string,
  modelName: string,
  wireModelName: string | null = null,
  /** Die schon aufgelöste Instanz der gewählten Lane (`resolveModel`). Trägt
   *  die erste Stufe jeder Lane ausser Mistral und Melious-Gemma: deren Getter
   *  baut die Kette selbst, alle anderen Anbieter (Panda, GreenPT, Cortecs)
   *  fahren mit dem, was die Auflösung schon gebaut hat. */
  selected: LanguageModel | null = null
): LaneStage[] {
  const declared = loopLaneTargets(provider, modelName, wireModelName);
  if (!isUnifiedGemma(provider, modelName)) {
    const first: LaneStage =
      provider === 'mistral' || selected == null
        ? stageModel({ provider: provider as Provider, model: modelName })
        : { provider: provider as Provider, model: modelName, languageModel: selected };
    return [first, ...declared.slice(1).map(stageModel)];
  }
  return demoteSlow(declared).map(stageModel);
}

/**
 * Das Veto, das die antwortschreibenden Slots der Ausweichkette mitgeben.
 *
 * AVOID_AS_SYNTH entschied bis 19.08.2026 nur, WELCHES Modell ein Slot wählt.
 * Wurde dieses Modell danach als zäh vermerkt, suchte `modelSiblings` einen
 * Ersatz — ohne die Regel noch einmal zu lesen — und landete auf
 * `litellm/verdigado-pro`, hinter dem am Proxy `gpt-oss:120b-ctx128k` liegt.
 * Genau das Modell also, das die Regel für diesen Zweck ausschliesst.
 */
const synthTargetAllowed = mayWriteAnswer;

/**
 * Sibling lane for the repair writer (`repairAnswer`), tried once when the
 * writer accepts the request and then goes silent: the first stage of the
 * writer's own loop chain (`resolveLoopLaneChain`) that is a different model —
 * `:speed` behind a Gemma `:balanced`, `UNIFIED_LANE_FALLBACKS` behind any other
 * lane. Null when no such stage may write answers.
 */
export function getRepairWriterFallback(writer: {
  provider: string;
  name: string;
  model: LanguageModel;
}): { model: LanguageModel; name: string; contextWindow: number } | null {
  const sibling = resolveLoopLaneChain(writer.provider, writer.name, null, writer.model).find(
    (stage) => stage.model !== writer.name
  );
  if (!sibling || !synthTargetAllowed(sibling)) return null;
  return {
    model: sibling.languageModel,
    name: sibling.model,
    contextWindow: isUnifiedGemma(sibling.provider, sibling.model)
      ? GEMMA_31B_ON_MELIOUS.contextWindow
      : getContextWindow(sibling.model, sibling.provider),
  };
}

/**
 * The repair writer's lane. Pure DECISION (no model
 * instantiation) — env-free & unit-testable. `null` provider means "honor the
 * resolved model as-is".
 *
 * `undecided` = no deliberate choice was made for this turn, so fall back to
 * the best-writer lane. Since the auto policy now resolves `auto` to a concrete
 * lane BEFORE the loop runs, that resolution IS a deliberate choice and callers
 * pass `false` — the policy's pick reaches the synth slot instead of being
 * silently replaced.
 *
 * AVOID_AS_SYNTH still applies either way, but it no longer has to catch the
 * Gemma lane: `gemma-litellm` now resolves to the Gemma answer lane directly
 * (see GEMMA_ANSWER_LANE), so the rewrite that used to save that lane from
 * `verdigado-think` is a no-op for it. The guard stays for the lanes it still
 * covers — gpt-oss and any agent config naming a think lane by hand.
 */
export function loopSynthChoice(
  resolvedModelName: string,
  undecided: boolean
): { provider: Provider | null; model: string } {
  const useWriter = undecided || AVOID_AS_SYNTH.test(resolvedModelName);
  if (!useWriter) return { provider: null, model: resolvedModelName };
  return isProviderConfigured(LOOP_SYNTH_PRIMARY.provider)
    ? LOOP_SYNTH_PRIMARY
    : LOOP_SYNTH_FALLBACK;
}

export function getRepairWriter(
  resolution: { model: LanguageModel; modelName: string; provider: string },
  undecided: boolean
): { model: LanguageModel; name: string; provider: string } {
  const choice = loopSynthChoice(resolution.modelName, undecided);
  if (choice.provider === null) {
    return { model: resolution.model, name: resolution.modelName, provider: resolution.provider };
  }
  return {
    model: getModel(choice.provider, choice.model, { acceptTarget: synthTargetAllowed }),
    name: choice.model,
    provider: choice.provider,
  };
}
