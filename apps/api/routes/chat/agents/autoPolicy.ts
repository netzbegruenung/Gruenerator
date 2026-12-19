/**
 * Auto-mode model & reasoning policy.
 *
 * `auto` used to be resolved on the CLIENT before the request went out, so it
 * only ever knew `threadMode` and the agent's `autoRoutingHint`. The intent —
 * the thing that actually describes the task — is produced by the classifier
 * on the server, one stage later. This module is where that decision now
 * lives: intent (+ complexity) in, model lane and reasoning strength out.
 *
 * It is deliberately PURE — no env access, no model instantiation, no imports
 * from `providers.ts`. That keeps it unit-testable without mocks and makes the
 * lane constants below importable by `providers.ts` without a cycle.
 *
 * ── What the auto model actually does per intent ────────────────────────────
 * The lane assignments below are not "which model is best" in the abstract.
 * For many intents the real work is delegated to a PINNED model and the auto
 * model only writes the surrounding chat text:
 *   - create_sheet / edit_current_doc → ops come from sheetAiService, pinned to
 *     mistral-medium-2604 with no fallback chain.
 *   - save_as_doc → document body comes from the `doc_generation` worker type.
 *   - sharepic → the answer text is a fixed template string in the router; the
 *     slogan comes from the Sharepic-Creator. Auto has NO effect, so
 *     `sharepic` is intentionally absent from the table.
 *   - edit_sheet → same pinned planner as create_sheet; the answer text is a
 *     fixed template in handleSheetEdit. Also absent from the table.
 *   - summary → summarizeNode already runs on the `heavy` intermediate stage.
 *
 * Every loop lane runs the unified loop (one model does tools + prose); the
 * split mode was removed in #5441.
 */

import {
  autoRoutingHintForSkillMention,
  getSystemAgent,
  resolveSkillMention,
} from '@gruenerator/shared/agents';
import { type ChatIntentId, intentsWithDisposition } from '@gruenerator/shared/chat-intents';

import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_PRIMARY,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_SPEED,
} from '../../../services/ai/gemmaHosts.js';
import { currentRestrictLarge4, filterLarge4Stages } from '../../../services/ai/modelCostPolicy.js';
import { MISTRAL_5_NANO } from '../../../services/ai/models.js';

import { getPipelineAgent } from './pipelines/index.js';

import type { AutoRoutingHint, SearchIntent } from '@gruenerator/contracts';

/**
 * Whether the turn thinks. Two values because every lane the resolver can
 * return is binary on the wire (#5494):
 *   - Mistral: `@ai-sdk/mistral` accepts `reasoningEffort` 'high' | 'none' only
 *     (anything else is a ZodError). Mistral 5 thinks a little even at `none`,
 *     which `MISTRAL_LOWEST_REASONING` writes as `low` on the wire.
 *   - Gemma on Melious: low/medium/high produced the same 380–590 reasoning
 *     tokens (measured 09.11.2026), so only on/off is real.
 *   - Gemma on Cortecs: `chat_template_kwargs.enable_thinking`, a boolean.
 * The scale used to have four steps (`low`/`medium`/`high`) from the gpt-oss
 * days, and `low` meant opposite things: Mistral read it as off, Gemma's single
 * pass as full thinking (12–37 s to the first token). Every `low` became `off`.
 *
 * Where it is read:
 *   - Single pass (`streamWithReasoningOrSdk`): `on` thinks on any lane.
 *   - Loop: only on Mistral (`providerOptions.mistral`). Gemma in the loop never
 *     thinks, deliberately: `meliousFetch` pins `reasoning_effort: 'none'`, and
 *     the 09.11.2026 probe in #5494 found no quality gain for 15–25 s of
 *     thinking per turn. The loop rows below still matter whenever a turn lands
 *     on Mistral: the MEDIUM overrides, Nano at the end of
 *     `UNIFIED_GEMMA_CHAIN`, and an Ultra selection (`POLICY_GRADED_SELECTIONS`
 *     in `resolveModel`).
 */
export type ReasoningSetting = 'off' | 'on';

export type Complexity = 'simple' | 'moderate' | 'complex';

/** A scalar applies to every complexity; the record grades by it. */
type ReasoningRule = ReasoningSetting | Record<Complexity, ReasoningSetting>;

/**
 * Keys into AVAILABLE_MODELS (providers.ts). Not the user-facing catalog.
 * Only the lanes the resolver can actually return; `gemma-4-26b` and `litellm`
 * left this union with the 07.08.2026 lane fold — they stay registered in
 * providers.ts for persisted thread ids and intermediate stages only.
 */
export const AUTO_LANE_IDS = ['gruenerator-medium', 'mistral-medium-3.5'] as const;
export type AutoLaneId = (typeof AUTO_LANE_IDS)[number];

interface AutoEntry {
  modelId: AutoLaneId;
  reasoning: ReasoningRule;
}

const graded = (
  simple: ReasoningSetting,
  moderate: ReasoningSetting,
  complex: ReasoningSetting
): Record<Complexity, ReasoningSetting> => ({ simple, moderate, complex });

/**
 * Gemma 4 31B (host: services/ai/gemmaHosts.ts) is now the single content-answer lane. Lane A (Gemma 4
 * 26B, Scaleway) and Lane D (GPT-OSS) were folded into it on 07.08.2026: both
 * were picked for speed over a small/latency-critical prose share, and Gemma 4
 * matches that latency (4.0s end to end, measured 2026-07-31)
 * without GPT-OSS's known weakness — it answers a forced tool call with prose,
 * which is what put a production PDF generation on the floor (see the artefact
 * note in services/ai/lanes.ts). `gemma-4-26b` and `litellm` stay registered in
 * providers.ts (persisted ids) but are no longer an auto-policy target.
 *
 * Der Ausweich ist der andere Gemma-Host (services/ai/gemmaHosts.ts).
 */
// Bis 18.12.2026 `gemma-litellm` — dieselbe Konfiguration, heute eine
// Alt-Kennung in LEGACY_MODEL_ALIASES (providers.ts).
const GEMMA: AutoLaneId = 'gruenerator-medium';
/** Die präzise Lane: `compute` — narrating
 *  pre-computed figures without letting the writer invent its own arithmetic
 *  needs the more careful lane (see the `compute` entry below) — und die
 *  präzise Lane der Overrides in `resolveAutoSelection`. */
// Der Name lügt (Medium 3.5 bis 12.10.2026, Large 4 bis 19.12.2026, seit
// 19.12.2026 Mistral 5 Flash über ULTRA_ROUTE) und bleibt: F0, gespeicherte
// Auswahl. Keine Alt-Kennung von `gruenerator-ultra` — eigenes Fenster
// (CTX_FULL) und eigener Ausweich, siehe AVAILABLE_MODELS.
const MEDIUM: AutoLaneId = 'mistral-medium-3.5';

/**
 * Intents the auto model genuinely cannot influence — the ONLY legitimate
 * reason to be absent from the table.
 *
 * Being a hand-written `Record<string, AutoEntry>` meant "deliberately absent"
 * and "forgotten" looked identical, and both silently took DEFAULT_ENTRY. Two
 * intents were in fact forgotten (`hilfe`, `create_pdf`) and nobody could tell.
 * With the exemption named, the table is exhaustive over SearchIntent and a new
 * intent breaks the build until someone decides.
 */
export const AUTO_POLICY_EXEMPT = [
  'sharepic',
  // Ops come from sheetAiService, pinned to mistral-medium-2604 like
  // create_sheet's; the answer text is a fixed template in handleSheetEdit.
  'edit_sheet',
] as const satisfies readonly SearchIntent[];
type ExemptIntent = (typeof AUTO_POLICY_EXEMPT)[number];

/**
 * Exported for the drift guard in autoPolicy.vitest.ts.
 *
 * The type already forces completeness at compile time; the runtime guard used
 * to re-check it by resolving an unknown intent and comparing the RESULT to
 * each real intent's result. That only worked while DEFAULT_ENTRY's lane was
 * unique — pointing the default at Gemma 4 made two legitimate Gemma intents
 * look like silent fallthroughs. Checking the keys is what the guard actually
 * means.
 */
export const POLICY: Record<Exclude<SearchIntent, ExemptIntent>, AutoEntry> = {
  // ── Content answers: Gemma 4 (31B) ──
  // Reports tool output: the lane makes the MCP calls and summarises them.
  mcp: { modelId: GEMMA, reasoning: 'off' },
  // summarizeNode runs on the `heavy` intermediate stage — same tier.
  summary: { modelId: GEMMA, reasoning: 'off' },
  chat_history: { modelId: GEMMA, reasoning: 'off' },
  // Narration over an artefact that is already IN CONTEXT (numbers, chart data,
  // scraped text). The premise is load-bearing: this lane REPEATS figures, it
  // does not produce them. A turn on 02.08.2026 broke it — one figure had been
  // computed, five were narrated — and the writer filled the gap with
  // arithmetic of its own, marking `42.000 + 84.000 = 120.000` as correct. Moved
  // to Mistral Medium on 07.08.2026 rather than staying on the shared prose
  // lane, so a regression here can't ride in on a change tuned for the other
  // content intents. The upstream fix still stands (computeArithmeticBatch
  // checks every claim, and the answer rule forbids ruling on anything outside
  // the checked block) — this is belt-and-braces, not a replacement for it.
  compute: { modelId: MEDIUM, reasoning: 'off' },
  chart: { modelId: GEMMA, reasoning: 'off' },
  scrape_url: { modelId: GEMMA, reasoning: 'off' },
  // Structured facts from system MCP sources — reporting, not writing.
  bahn: { modelId: GEMMA, reasoning: 'off' },
  wetter: { modelId: GEMMA, reasoning: 'off' },
  hotel: { modelId: GEMMA, reasoning: 'off' },
  reise: { modelId: GEMMA, reasoning: 'off' },
  umfragen: { modelId: GEMMA, reasoning: 'off' },
  // Reporting retrieved documentation sections back — the same shape as `mcp`
  // above.
  hilfe: { modelId: GEMMA, reasoning: 'off' },
  // `research_wrapper` lived here while a research turn only framed a
  // ready-made answer in two sentences. With the research/web merge the model
  // writes the whole answer from raw sources, so a research turn is ordinary
  // synthesis and takes the default lane like `web` does.

  // ── Prose over sources: Gemma 4 (31B) ──
  //
  // `research` denkt auf `moderate` eine Stufe mehr als der Rest der Familie,
  // und der Grund ist NICHT der Intent, sondern die Materialmenge: der
  // Einzeldurchlauf leitet seinen Tier aus dem Intent ab
  // (`resolveSearchTier`: `research` → `gruendlich`, alle anderen →
  // `standard`), und das sind 10 statt 5 Quellen für dieselbe Schreibarbeit.
  //
  // Die Aussage gilt damit nur für den EINZELDURCHLAUF. In der Schleife
  // resolvet `web_search` seinen Tier selbst — Voreinstellung `gruendlich`,
  // und ein angefragtes `standard` wird dorthin hochgeklemmt (searchTools.ts,
  // `resolveSearchTier`) —, also bekommt dort JEDER Intent die 10 Quellen und
  // die Stufe steht ohne ihren Grund da. Gemessen wird sie trotzdem: der Loop
  // löst sein Synth-Modell über dieselbe Tabelle auf
  // (`agenticRespondService` → `resolveModel` → `resolveAutoSelection`), und
  // ein per Erwähnung erzwungener Turn behält seinen Intent.
  //
  // Bleibt (H-Regel: ein begründeter Anker wird dokumentiert, nicht
  // gleichgemacht). Wer sie fallen lässt, macht damit eine Aussage über den
  // Einzeldurchlauf — dort steht der Grund noch.
  research: { modelId: GEMMA, reasoning: graded('off', 'on', 'on') },
  search: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  web: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  compare: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  examples: { modelId: GEMMA, reasoning: 'off' },
  pressemitteilung_examples: { modelId: GEMMA, reasoning: 'off' },
  bundestag: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  abgeordnetenhaus: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  antragsgruen: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  abgeordnetenwatch: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  news: { modelId: GEMMA, reasoning: graded('off', 'off', 'on') },
  // Tier-3.5 loop demotion: the loop's model picks its own tools.
  agentic: { modelId: GEMMA, reasoning: 'off' },
  // Creative short-form — thinking does not help here.
  social_post: { modelId: GEMMA, reasoning: 'off' },
  image: { modelId: GEMMA, reasoning: 'off' },

  // ── Plattform-Aktionen und Dokumente: Gemma 4 (31B) ──
  //
  // Bis zum 12.10.2026 Mistral Medium 3.5 — umgestellt aus Kostengründen.
  // Mistral Medium bleibt als Ausweich nur über die Fallback-Ketten im Spiel.
  //
  // Der Grund für Medium war eine Messung auf `evals/corpus/autolane.jsonl`
  // (save_as_doc): Gemma 4 lehnte dort ab („keinen Zugriff auf dein
  // Dateisystem") und brauchte 4–5x so lange. Gemessen wurde damals auf dem
  // Verdigado-Host, heute läuft Gemma auf Cortecs; vor jedem Rückbau
  // `EVAL_FILTER=autolane` gegen diese Tabelle laufen lassen.
  save_as_doc: { modelId: GEMMA, reasoning: 'off' },
  modify_doc: { modelId: GEMMA, reasoning: 'off' },
  share_doc: { modelId: GEMMA, reasoning: 'off' },
  artifact: { modelId: GEMMA, reasoning: 'off' },

  edit_current_doc: { modelId: GEMMA, reasoning: 'on' },
  edit_current_board: { modelId: GEMMA, reasoning: 'on' },
  create_sheet: { modelId: GEMMA, reasoning: 'on' },
  create_presentation: { modelId: GEMMA, reasoning: 'on' },
  // Stillgelegt (09/2026) — total über `SearchIntent`; der Dauerauftrag läuft
  // als `agentic` mit Pin auf das Werkzeug `recurring_tasks`.
  create_recurring_task: { modelId: GEMMA, reasoning: 'on' },
  // Same family as its three siblings above: generate structured content AND
  // narrate a platform action the model cannot see in its context. It was the
  // only create_* intent missing from the table, so it took the speed lane —
  // exactly the setup the save_as_doc measurement above documents as producing
  // capability refusals ("Ich kann keine neuen Dateien erstellen") while the
  // artefact is created anyway.
  create_pdf: { modelId: GEMMA, reasoning: 'on' },
  // Same family: structured content plus a platform action the model cannot see.
  create_explainable: { modelId: GEMMA, reasoning: 'on' },
  // The router rewrites this to `agentic`; kept as a safety net.
  modify_board: { modelId: GEMMA, reasoning: 'on' },
  // The vision override in resolveModel wins over this anyway.
  image_edit: { modelId: GEMMA, reasoning: 'off' },

  // ── Short/direct turns: Gemma 4 (31B) — the former speed lane, folded in on 07.08.2026 (see the lane comment above) ──
  // The substance is in the message, so the work is formulating, not
  // reasoning. A complex rewrite carried `low` until #5494, which Mistral read
  // as off and Gemma as full thinking; it is off on both now.
  produktion: { modelId: GEMMA, reasoning: 'off' },
  direct: { modelId: GEMMA, reasoning: 'off' },
  // Ungraded, unlike `direct`: a greeting has no complexity axis to grade on —
  // the gate that produces it only fires when the message is a greeting and
  // nothing else. Spending reasoning tokens on "Hallo" is pure latency.
  greeting: { modelId: GEMMA, reasoning: 'off' },
};

/**
 * Unknown/absent intent → Gemma 4.
 *
 * This was the GPT-OSS speed lane until the 2026-07-31 wind-down. A catch-all
 * is exactly where GPT-OSS is most dangerous: an unlisted intent may well be
 * one that forces a tool call, and GPT-OSS answers those with prose. Gemma 4
 * costs no meaningful latency here (4.0s) and writes the better German.
 */
const DEFAULT_ENTRY: AutoEntry = { modelId: GEMMA, reasoning: 'off' };

/**
 * Intents with no inherent task shape. Only these may be overridden by an
 * agent's `autoRoutingHint`; a `create_sheet` turn stays on the tool lane no
 * matter which agent is active.
 *
 * ABGELEITET: die `prose`-Disposition plus `agentic`. „Keine eigene
 * Aufgabenform" ist genau, was `prose` sagt (kein Werkzeug, Einzelpfad) —
 * `greeting` stand hier bisher mit der Begründung, es sei einmal Teil von
 * `direct` gewesen, und ist über die Ableitung ohne Sonderfall dabei. `agentic`
 * kommt hinzu, weil es der AUFFANGWERT ist: der Planer wählt die Werkzeuge
 * erst, also gibt das Verdikt selbst noch keine Form vor.
 *
 * Die Ableitung ist die Aussage: ein künftiger `prose`-Intent ist automatisch
 * überschreibbar, statt dass jemand daran denken muss.
 */
const HINT_OVERRIDABLE: ReadonlySet<ChatIntentId> = new Set<ChatIntentId>([
  ...intentsWithDisposition('prose'),
  'agentic',
]);

/**
 * Membership-Test, der ein unverengtes `string` annimmt.
 *
 * `intent` kommt hier laut `resolveAutoSelection` als Wire-String an — die
 * Datei nennt diesen Boundary bereits für den `POLICY`-Lookup. Der Cast steht
 * deshalb EINMAL neben der Menge statt an ihren drei Aufrufstellen; ein
 * Nicht-Mitglied liefert `false`, genau wie der Lookup auf DEFAULT_ENTRY fällt.
 */
function isHintOverridable(intent: string): boolean {
  return HINT_OVERRIDABLE.has(intent as ChatIntentId);
}

/**
 * Output-contract shapes (see `taskShape.ts`, which imports this union so the
 * detector and the policy cannot drift). Same override scope as the agent
 * hint, same reasoning: a `create_sheet` turn is already on its pinned lane no
 * matter what shape the text carries.
 */
export type TaskShape = 'code' | 'strict_format';

function gradeReasoning(rule: ReasoningRule, complexity: Complexity): ReasoningSetting {
  return typeof rule === 'string' ? rule : rule[complexity];
}

export interface AutoSelection {
  modelId: AutoLaneId;
  reasoning: ReasoningSetting;
}

export interface AutoSelectionInput {
  intent?: string | null | undefined;
  /**
   * Prose verdict an `agentic` turn was demoted from (`loopDemotedFromProse`).
   * The table lookup, hint and material rules then see that verdict instead of
   * `agentic`, so the loop keeps the prose lane and reasoning level. Ignored
   * for any other intent.
   */
  demotedFromProse?: string | null | undefined;
  complexity?: Complexity | null | undefined;
  agentId?: string | null | undefined;
  /**
   * The recipe fixed before the turn (pinned or @-mentioned,
   * `activeSkillMention`). Its `autoRoutingHint` applies where the agent
   * declares none — a recipe the loop loads mid-turn comes too late for this.
   */
  recipeMention?: string | null | undefined;
  /**
   * Surfaces that run no classifier and therefore have no intent. `notebook`
   * is RAG-grounded and pinned to Gemma 4 for clients that send `auto`
   * (Grün-O-Mat, `/chat?mode=notebook`) — bis 12.10.2026 Mistral Medium. The notebook pages resolve
   * `auto` themselves to Mittel since 06.10.2026 (resolveAutoModel); the
   * Grün-O-Mat runs `fast` and was not part of that measurement.
   */
  surface?: 'notebook' | null | undefined;
  /**
   * Output contract detected on the turn (`detectTaskShape`): machine-readable
   * output (`code`) or an explicitly checkable format order (`strict_format`).
   * Routes the neutral intents to the precise writer.
   */
  taskShape?: TaskShape | null | undefined;
  /**
   * Characters of MATERIAL the turn carries — this turn's upload plus every
   * document carried over from earlier turns (`turnMaterialChars`). Above
   * MATERIAL_LANE_MIN_CHARS the turn is work ON a text, not a question about
   * the world, and takes the precise lane with reasoning on.
   *
   * The signal `taskShape` cannot be: a format contract has to be *phrased*, so
   * detecting it means guessing at wordings, and a detector only ever knows the
   * formulations it was built against. A carried document has a length no
   * matter how its owner writes.
   */
  materialChars?: number | null | undefined;
  /**
   * Darf die präzise Lane (Mistral Medium 3.5, seit 12.10.2026 Large 4) für
   * diesen Zug angesteuert werden? Default true. Die DE-Modellkosten-Regel
   * (Plan 2026-12-15-de-modellkosten.md) setzt hier false, wenn das Konto nicht
   * ausdrücklich `gruenerator-ultra` gewählt hat: `compute`, Agenten-Hint
   * `precise`, Output-Contracts und Material-Arbeit laufen dann auf Gemma 4.
   */
  allowLarge4?: boolean;
}

/**
 * Above this much carried material the turn counts as document work.
 *
 * Same magnitude as INLINE_MATERIAL_MIN_CHARS in streamContext.ts, and for the
 * same reason: that is where a paste stops being a sentence and starts being a
 * document worth persisting. Not imported across the layer boundary — the
 * policy must stay testable without the request pipeline — but the two are
 * meant to move together.
 */
export const MATERIAL_LANE_MIN_CHARS = 3_000;

/**
 * Die Lane für Schritt 1 eines Pipeline-Agenten (Einfache/Leichte Sprache).
 *
 * GEMMA statt MEDIUM, und das ist die Korrektur eines gemessenen Ausfalls:
 * Am 13.08.2026 lief eine Übertragung von 5.838 Zeichen über die Material-Regel
 * unten auf Mistral Medium 3.5 mit `reasoning: medium`. Mistrals Dial ist binär,
 * also wurde daraus `reasoning_effort: 'high'`; das Modell dachte drei Minuten
 * lang — inhaltlich brauchbar, aber stark wiederholend —, schrieb kein einziges
 * Antwort-Token und starb an der Turn-Uhr. Der Nutzer verlor den ganzen Zug.
 *
 * Gemma 4 31B denkt ~2.500 Zeichen und ist nach 13 s fertig (ohne Denken 3,5 s).
 *
 * `off` seit 14.08.2026, VERSUCHSWEISE — der Wert stand auf `medium`. Diese
 * Lane hat das Denken an dem Vormittag in KEINEM gemessenen Lauf zu Ende
 * gebracht: jeder endete mit „120000ms gedacht ohne zu antworten — zweiter
 * Versuch ohne Denken". Die ausgelieferte Fassung kam also
 * ohnehin jedes Mal vom Pfad ohne Denken; `medium` kaufte nichts und kostete
 * zwei Minuten pro Zug. `off` macht daraus die Voreinstellung, statt sie
 * zweimal anzulaufen.
 *
 * Zurückdrehen, sobald ein Lauf zeigt, dass das Denken hier durchkommt und die
 * Fassung besser macht — die Stufen selbst sind auf dieser Lane ohnehin Rauschen
 * (low/medium/high: 2533/2589/2412 Zeichen Reasoning, Messtabelle in
 * `services/ai/openAiReasoningStream.ts`), die Frage ist nur an/aus.
 *
 * Warum die Entscheidung HIER und nicht in der Pipeline-Registry steht: die
 * Registry sagt ausdrücklich, dass sie keine Modellwahl deklariert (zwei Orte,
 * die dasselbe entscheiden, driften). Lanes entscheidet diese Datei.
 */
const PIPELINE_LANE: AutoEntry = { modelId: GEMMA, reasoning: 'off' };

/**
 * The class a recipe asks for: its own `autoRoutingHint`, else the one of the
 * agent that owns it. The recipe stands in front of that agent since 11/2026
 * (#6122), so `@bundestagsrecherche` on the universal agent keeps the lane the
 * Bundestag agent had.
 */
function recipeRoutingHint(mention: string): AutoRoutingHint | null {
  const owner = resolveSkillMention(mention);
  return (
    autoRoutingHintForSkillMention(mention) ??
    (owner ? getSystemAgent(owner)?.autoRoutingHint : null) ??
    null
  );
}

/**
 * Resolve `auto` to a concrete lane + reasoning strength.
 *
 * Order: surface pin → pipeline pin → table lookup by intent → complexity
 * grading → agent hint override → task-shape override → material override (the
 * last three on the neutral intents only). The material override runs last
 * because it is the only one that also raises reasoning.
 */
export function resolveAutoSelection(input: AutoSelectionInput): AutoSelection {
  const intent =
    input.intent === 'agentic' && input.demotedFromProse
      ? input.demotedFromProse
      : (input.intent ?? 'produktion');
  const complexity = input.complexity ?? 'simple';
  // DE-Modellkosten-Regel: ohne Large-4-Freigabe fällt die präzise Lane auf
  // Gemma 4 zurück (statt Mistral Medium 3.5 / Large 4).
  const allowLarge4 = input.allowLarge4 ?? true;
  const preciseLane = (): AutoLaneId => (allowLarge4 ? MEDIUM : GEMMA);

  // Vor allen Overrides: ein Pipeline-Agent hat seine Aufgabe schon
  // festgelegt (`forceIntent: 'produktion'`, eigenes Material, eigene
  // Prüfkette). Hint, taskShape und Material-Regel hätten hier nichts mehr zu
  // entscheiden — sie würden nur die Lane wegdrehen, auf der die Kette misst.
  if (input.agentId && getPipelineAgent(input.agentId)) {
    return {
      modelId: PIPELINE_LANE.modelId,
      reasoning: gradeReasoning(PIPELINE_LANE.reasoning, complexity),
    };
  }

  if (input.surface === 'notebook') {
    return {
      modelId: GEMMA,
      // No classifier on this surface, so no complexity either: the grade
      // read `simple` → `low` here, which Gemma took as full thinking. Off
      // since #5494: 3 wins each, 21 ties out of 27, 18.0 s → 12.7 s median
      // (evals/answer/answer-eval-thinking-2026-12-01.md).
      reasoning: 'off',
    };
  }

  // `intent` arrives as a wire string, so the lookup is a genuine boundary: the
  // table is exhaustive over SearchIntent at COMPILE time, but nothing stops a
  // caller passing something else at runtime, and that must still resolve to
  // DEFAULT_ENTRY (the Gemma content lane) rather than throw. Never point that
  // default at GPT-OSS — an unlisted intent may force a tool call, which
  // GPT-OSS answers with prose (see the DEFAULT_ENTRY note).
  const entry = (POLICY as Partial<Record<string, AutoEntry>>)[intent] ?? DEFAULT_ENTRY;

  // `'creative'`/`'research'` hints are absent here on purpose: every
  // HINT_OVERRIDABLE intent already defaults to GEMMA after the 07.08.2026
  // lane fold, so those branches would be no-ops. Re-add a branch the day a
  // HINT_OVERRIDABLE intent's default stops being GEMMA.
  let modelId = entry.modelId === MEDIUM && !allowLarge4 ? GEMMA : entry.modelId;
  if (isHintOverridable(intent)) {
    const hint =
      (input.agentId ? getSystemAgent(input.agentId)?.autoRoutingHint : undefined) ??
      (input.recipeMention ? recipeRoutingHint(input.recipeMention) : null);
    if (hint === 'precise') modelId = preciseLane();
  }
  // AFTER the agent hint on purpose: an output contract is the user's own
  // format order, and format fidelity beats an agent's voice preference. Same
  // scope as the hint — a pinned tool intent stays on its lane regardless.
  if (input.taskShape != null && isHintOverridable(intent)) {
    modelId = preciseLane();
  }

  let reasoning = gradeReasoning(entry.reasoning, complexity);

  // A turn that carries a document is work ON that text, and the work is
  // almost always comparison: translate it, check it, map it against itself.
  // Measured 13.08.2026 on exactly such a thread — four turns, all
  // `complexity=complex`, all graded `reasoning=low` because `agentic` carries
  // a flat 'low' (off since #5494) that no complexity staffing touches. The model then rated
  // eight of eight paragraphs "vollständig", missed a modality shift ("kann
  // günstiger machen" → "ist günstiger") and contradicted its own table one
  // turn later. Reading two long texts against each other without thinking is
  // what that looks like.
  //
  // Lifts reasoning only, never lowers it: an intent that already asks for more
  // keeps what it asks for.
  if ((input.materialChars ?? 0) >= MATERIAL_LANE_MIN_CHARS && isHintOverridable(intent)) {
    modelId = preciseLane();
    reasoning = 'on';
  }

  return { modelId, reasoning };
}

/**
 * ── Loop slot policy ────────────────────────────────────────────────────────
 * Declared here so the loop slots and the single-pass answer read as ONE
 * policy instead of two systems overriding each other. `providers.ts` turns
 * these into LanguageModel instances (it owns env + getModel).
 */

/** SYNTH: best German writer, and never a reasoning lane (latency).
 *
 *  Host und Modellname kommen aus `services/ai/gemmaHosts.ts` — dort steht die
 *  eine Entscheidung, wer Gemma 4 bedient, samt Messreihe. Ein hier
 *  hart notierter Host wäre genau die Art Drift, die der zentrale
 *  Wechselpunkt beendet.
 *
 *  Der Ausweich ging bis 19.08.2026 auf `litellm/verdigado-pro` — „die
 *  always-up Lane". Am Proxy nachgemessen liegt hinter diesem Alias
 *  `gpt-oss:120b-ctx128k`, also genau das Modell, das AVOID_AS_SYNTH unten
 *  ausschliesst. Der Ausweich zeigte damit auf ein Verbots-Modell. Mistral
 *  Medium ist die verbleibende immer-erreichbare Lane, die die Policy für
 *  diesen Zweck zulässt — und bleibt es bewusst: der ANDERE Gemma-Host wäre
 *  qualitativ die nähere Wahl, teilt aber mit dem Primär die Modellfamilie.
 *  Wenn Gemma selbst das Problem ist, hilft nur eine andere Familie. */
export const LOOP_SYNTH_PRIMARY = {
  provider: GEMMA_31B_PRIMARY.provider,
  model: GEMMA_31B_PRIMARY.model,
};
export const LOOP_SYNTH_FALLBACK = {
  provider: MISTRAL_5_NANO.provider,
  model: MISTRAL_5_NANO.model,
};

/**
 * Die Synth-Fallback-Stufe für den aktuellen Request-Kontext.
 *
 * DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): ist der Kontext
 * beschränkt, fällt die Kette nicht auf Large 4 zurück, sondern auf den zweiten
 * Gemma-Vertragspartner (Cortecs). Sind alle Gemma-Varianten ausgefallen, gibt
 * es einen verständlichen Fehler statt einer kostenpflichtigen Hochstufung.
 */
export function loopSynthFallbackForContext(): {
  provider: 'mistral' | 'melious' | 'greenpt' | 'cortecs' | 'litellm' | 'hetzner';
  model: string;
} {
  if (!currentRestrictLarge4()) return LOOP_SYNTH_FALLBACK;
  return { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model };
}

/**
 * `UNIFIED_GEMMA_CHAIN` ohne Large-4-Stufe, wenn der aktuelle Kontext beschränkt
 * ist — der automatische Ausweich am Ende der Gemma-Kette entfällt dann.
 */
export function unifiedGemmaChainForContext(): readonly (typeof UNIFIED_GEMMA_CHAIN)[number][] {
  return filterLarge4Stages(UNIFIED_GEMMA_CHAIN);
}

/** Wohnt in `gemmaHosts.ts` neben den anderen Gemma-Hosts — von dort zieht
 *  auch `modelSiblings.ts` ihn. Hier re-exportiert für die Ketten unten. */
export { GEMMA_31B_ON_MELIOUS_SPEED };

/**
 * Lane ladder for a unified Gemma turn: Gemma 4 31B on Melious, then the same
 * weights on Melious' `:speed` upstream, then Mistral 5 Nano (another model
 * family) — each step taken if the lane before rejects or goes silent before
 * any tool call or output (`runLaneChain`). Deliberately no Cortecs stage —
 * Gemma runs via Melious (decision 05.11.2026).
 */
export const UNIFIED_GEMMA_CHAIN = [
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_ON_MELIOUS_SPEED,
  LOOP_SYNTH_FALLBACK,
] as const;

/**
 * Behind every loop lane that is not a Melious Gemma (Ultra and auto turns on
 * Mistral 5 Flash, Panda, GreenPT, Cortecs Gemma): the mirror of the Gemma ladder above,
 * which ends on Mistral. Taken only if the lane rejects or stays silent before
 * any tool call or output (`runLaneChain`); a stream that hangs that way
 * otherwise sat until the hard cap (#5422 pattern). `:speed` because it is the
 * fast Gemma upstream and takes wide bodies. Until the split mode went (#5441)
 * the non-Mistral lanes had the planner ladder behind their tool phase instead.
 */
export const UNIFIED_LANE_FALLBACKS = [GEMMA_31B_ON_MELIOUS_SPEED] as const;

/** Models that must NEVER write the loop answer: reasoning/"think" lanes (slow),
 *  gpt-oss (verified tool-call fail / reasoning leak) und die chinesisch
 *  trainierten Lanes. Letztere sind heute nirgends mehr wählbar — der Zweig
 *  bleibt als zweite Sicherung neben `isExcludedTextModel`, weil
 *  ein Modellname aus der Umgebung kommen kann und dort wieder einer stehen
 *  könnte. Any of these in the synth slot is rewritten to the
 *  best-writer lane. Stays active even when the policy chose the model.
 *
 *  DIE VERDIGADO-NAMEN BLEIBEN DRIN, obwohl der Host seit dem 29.08.2026 keine
 *  Lane mehr bedient (services/ai/litellmRetired.ts). Sie stehen in
 *  persistierten Thread-Zuständen und in gespeicherten Modell-Einstellungen;
 *  diese Liste prüft NAMEN, nicht Modelle, und ein alter Name, der hier
 *  durchfiele, wäre wieder ein Denkmodell im Synth-Slot. `gpt-oss` bleibt aus
 *  demselben Grund: gpt-oss-Namen stehen in gespeicherten Einstellungen. */
export const AVOID_AS_SYNTH = /verdigado-think|verdigado-pro|qwen|gpt-oss/i;

/**
 * Darf dieses Modell eine NUTZER-ANTWORT schreiben?
 *
 * Dieselbe Frage wie AVOID_AS_SYNTH, nur als Prädikat — damit die Stellen, die
 * ein Ausweichziel wählen, sie stellen können, ohne die Regex zu kennen. Sie
 * gilt für jede Lane, die am Ende Prosa an einen Menschen schickt: den
 * Reparatur-Schreiber samt Ausweich, die Loop-Lane und die
 * Einzeldurchlauf-Antwort.
 */
export function mayWriteAnswer(target: { model: string }): boolean {
  return !AVOID_AS_SYNTH.test(target.model);
}
