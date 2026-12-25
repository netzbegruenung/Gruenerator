/**
 * Chat eval runner — the live E2E tier. Runs each corpus SCENARIO (1..N turns)
 * against a real chat backend over SSE, threads threadId + wire history across
 * turns, answers clarification interrupts via /resume, parses each stream into
 * a structured trace, runs the deterministic assertions, prints a scorecard and
 * diffs against a saved baseline so regressions surface as red deltas.
 *
 * Two surfaces (scenario `surface`, default 'chat'): the chat endpoint
 * /api/chat-graph/stream, and the notebook endpoint
 * /api/chat-service/notebook/stream. They differ in wire shape (UIMessage
 * `parts` vs ModelMessage `content`) and in event vocabulary, so each gets its
 * own trace builder — see parseTraceNotebook.ts.
 *
 *   pnpm --filter @gruenerator/api eval:chat
 *
 * Env:
 *   EVAL_BASE_URL   backend base (default http://localhost:3001)
 *   EVAL_BYPASS_TOKEN  x-dev-auth-bypass token (required unless the backend is open)
 *   EVAL_MODEL_ID   pin a model lane for every case (e.g. 'gemma-4').
 *                   ACHTUNG: 'mistral' und 'auto' pinnen NICHT — `resolveModel`
 *                   behandelt beide als „auto", der Lauf misst dann die
 *                   Auto-Policy. Eine echte Mistral-Lane heisst
 *                   'mistral-medium-3.5'. Siehe README, Abschnitt „Run".
 *   EVAL_FILTER     only run cases whose id/category contains this substring
 *   EVAL_ALLOW_GENERIC_PERSONAS=1  run even though INTERN_CONTENT_DIR is missing
 *                   (der Lauf misst dann generische Personas — siehe
 *                   internalPromptsVerdict)
 *   EVAL_SLOW=1     include scenarios tagged `slow` (golden long threads)
 *   EVAL_NOTEBOOK=1 include notebook-surface scenarios (tagged `notebookLane`)
 *   EVAL_LOOP_OFF=1 das Backend läuft mit CHAT_AGENT_LOOP=false — Turns mit
 *                  `expectWhenLoopOff` prüfen dann jene Zusicherung
 *   EVAL_DEEP_RESEARCH=1  include the real `@deepresearch` runs (tagged
 *                   `deepResearchLane`). Minutes and money per run, and they
 *                   spend the shared daily allowance — off by default.
 *   EVAL_SYSTEM_MCP=1  include scenarios that need the SYSTEM MCP servers
 *                   (bahn/wetter/news/hotel; tagged `systemMcpLane`). Ohne die
 *                   `SYSTEM_MCP_*_URL` am Backend weicht der Loop auf
 *                   `web_search` aus — rot, ohne Aussage über den Code.
 *   EVAL_USER_NOTEBOOK_ID  include scenarios tagged `userNotebookLane` and
 *                   substitute this id for `{{EVAL_USER_NOTEBOOK_ID}}` in their
 *                   prompts, `notebookIds` and `collectionIds`. Must be a notebook the bypass
 *                   user owns (see corpus/notebook-tools.jsonl).
 *   EVAL_EXTRA_CORPUS_DIR  also load the .jsonl files of this directory —
 *                   scenarios that must not live in this public repo (the
 *                   BGSt questions sit in gruenerator-intern under evals/).
 *   EVAL_NOTEBOOK_ANSWER_MODE  send this answerMode (auto|chat|praezision)
 *                   for every notebook scenario instead of its own.
 *   EVAL_ATTACHED_DOC_ID  include scenarios tagged `attachedDocLane` and
 *                   substitute this id for `{{EVAL_ATTACHED_DOC_ID}}` in their
 *                   `documentChatIds`. Must be a multi-page document the bypass
 *                   user uploaded in a chat (see corpus/attached-doc-tools.jsonl).
 *   EVAL_MEMORY=1   include scenarios that seed the eval account's memory
 *                   (`memories`). Needs EVAL_CONCURRENCY=1 and an account whose
 *                   memory is empty — both checked before the first request.
 *   EVAL_CONCURRENCY  scenarios to run in parallel (default 1; turns stay serial)
 *   EVAL_BASELINE   baseline JSON path (default ./evals/baseline.json)
 *   EVAL_UPDATE_BASELINE=1  overwrite the baseline with this run's results
 *   EVAL_RECORD_DIR record each turn's raw SSE body to <dir>/<id>.t<n>.sse
 *                   (Playwright fixture source)
 *   EVAL_DECISION_DIR  read the backend's decision journals back from this
 *                   directory and render <dir>/<id>.map.txt per scenario.
 *                   Requires that backend to run with NODE_ENV=development and
 *                   CHAT_DECISION_LOG_DIR pointing at the SAME path.
 *
 * Deterministic assertions only — no model calls here. The LLM-judge pass
 * (eval:judge) consumes the enriched last-run.json this writes.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { notebookAnswerModeSchema } from '@gruenerator/contracts';

import {
  ampelMarke,
  bewerteFall,
  gilltAlsBestanden,
  zusammenfassen,
  zusammenfassungZeilen,
} from './ampel.js';
import { runAssertions } from './assertions.js';
import { loadCorpus } from './corpus.js';
import { mergeJournals, readDecisionJournal } from './decisionLog.js';
import { buildFillerHistory } from './fixtures/fillerTurns.js';
import { parseSseEvents, buildTrace } from './parseTrace.js';
import { buildNotebookTrace } from './parseTraceNotebook.js';
import { renderDecisionMap, type DecisionMapTurn } from './renderDecisionMap.js';
import {
  type CaseResult,
  type ChatTrace,
  type EvalScenario,
  type EvalTurn,
  type ScenarioContext,
  type TurnResult,
} from './types.js';

const HERE = dirname(fileURLToPath(import.meta.url));
// An unset repo secret arrives as '' , not undefined — `??` would keep it and
// every case then dies with an unhelpful "Failed to parse URL from /api/...".
const BASE_URL = process.env.EVAL_BASE_URL?.trim() || 'http://localhost:3001';
const BYPASS = process.env.EVAL_BYPASS_TOKEN ?? '';
const MODEL_ID = process.env.EVAL_MODEL_ID;
const FILTER = process.env.EVAL_FILTER ?? '';
const SLOW = process.env.EVAL_SLOW === '1';
/**
 * Der Operator sagt der Auswertung, dass das Backend mit `CHAT_AGENT_LOOP=false`
 * läuft. Ein Szenario kann das nicht selbst wissen: die Flagge wird
 * backend-seitig zur Request-Zeit gelesen, der Harness postet nur gegen einen
 * Server, den jemand anders gestartet hat. Turns mit `expectWhenLoopOff`
 * prüfen dann diese Zusicherung statt `expect`.
 */
const LOOP_OFF = process.env.EVAL_LOOP_OFF === '1';
const USER_NOTEBOOK_ID = process.env.EVAL_USER_NOTEBOOK_ID?.trim() ?? '';

function withUserNotebook(text: string): string {
  return text.replaceAll('{{EVAL_USER_NOTEBOOK_ID}}', USER_NOTEBOOK_ID);
}

const ATTACHED_DOC_ID = process.env.EVAL_ATTACHED_DOC_ID?.trim() ?? '';

const EXTRA_CORPUS_DIR = process.env.EVAL_EXTRA_CORPUS_DIR?.trim() ?? '';

/** Überschreibt `notebookAnswerMode` jedes Notebook-Szenarios (Gegenprobe chat gegen auto). */
const NOTEBOOK_ANSWER_MODE = (() => {
  const raw = process.env.EVAL_NOTEBOOK_ANSWER_MODE?.trim();
  if (!raw) return null;
  const parsed = notebookAnswerModeSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`EVAL_NOTEBOOK_ANSWER_MODE: unknown mode "${raw}"`);
  return parsed.data;
})();

const CONCURRENCY = (() => {
  const n = Number.parseInt(process.env.EVAL_CONCURRENCY ?? '', 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
})();
const BASELINE_PATH = process.env.EVAL_BASELINE ?? join(HERE, 'baseline.json');
const RECORD_DIR = process.env.EVAL_RECORD_DIR ?? '';
/**
 * Where the backend was told to drop its decision journals — i.e. the SAME path
 * that backend has in CHAT_DECISION_LOG_DIR. Setting it makes this runner send
 * a correlation header per turn and render one decision map per scenario.
 *
 * Requires filesystem access to the backend host, so in practice: a local
 * `pnpm dev:backend`. Against a deployed target the maps stay absent and the
 * run degrades to what it always was — real answers, no visible reasoning.
 */
const DECISION_DIR = process.env.EVAL_DECISION_DIR ?? '';

/** Vercel UIMessage wire shape (the backend reads `parts`, not `content`). */
interface WireMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: { type: 'text'; text: string }[];
  /** Notebook-Fläche: in welchem Modus diese Antwort lief (`answer_mode`-Event)
   *  — der Client schickt ihn in der History mit, der Auto-Wächter liest ihn. */
  answerMode?: 'chat' | 'praezision';
}

function wireMessage(id: string, role: 'user' | 'assistant', text: string): WireMessage {
  return { id, role, parts: [{ type: 'text', text }] };
}

function selectedCorpus(): EvalScenario[] {
  return loadCorpus(HERE, {
    filter: FILTER,
    slow: SLOW,
    mcp: process.env.EVAL_MCP === '1',
    notebook: process.env.EVAL_NOTEBOOK === '1',
    systemMcp: process.env.EVAL_SYSTEM_MCP === '1',
    deepResearch: process.env.EVAL_DEEP_RESEARCH === '1',
    bgstKorpus: process.env.EVAL_BGST_KORPUS === '1',
    memory: process.env.EVAL_MEMORY === '1',
    userNotebook: USER_NOTEBOOK_ID !== '',
    attachedDoc: ATTACHED_DOC_ID !== '',
    ...(EXTRA_CORPUS_DIR ? { extraCorpusDir: EXTRA_CORPUS_DIR } : {}),
  });
}

async function postSse(
  path: string,
  body: Record<string, unknown>,
  logId?: string,
  locale?: string
): Promise<{ rawBody: string; networkError: string | null }> {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(BYPASS ? { 'x-dev-auth-bypass': BYPASS } : {}),
        // Names the file the backend writes its decision journal to. Ignored
        // unless that backend runs with CHAT_DECISION_LOG_DIR in development.
        ...(DECISION_DIR && logId ? { 'x-decision-log-id': logId } : {}),
        ...(locale ? { 'x-user-locale': locale } : {}),
      },
      body: JSON.stringify(body),
    });
    const rawBody = await res.text();
    return { rawBody, networkError: res.ok ? null : `HTTP ${res.status}` };
  } catch (err) {
    return { rawBody: '', networkError: err instanceof Error ? err.message : String(err) };
  }
}

async function memoryRequest(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(BYPASS ? { 'x-dev-auth-bypass': BYPASS } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(`${method} ${path}: HTTP ${res.status} ${String(json.message ?? '')}`.trim());
  }
  return json;
}

/**
 * Das Gedächtnis gehört dem Konto, nicht dem Szenario. Parallel liefe jedes
 * andere Szenario mit fremden Einträgen im Prompt, und ein Konto mit eigenen
 * Einträgen verfälscht jeden Fall. Ein leeres Konto zu Beginn ist zugleich,
 * was `clearRunMemories` das vollständige Leeren erlaubt.
 */
async function assertMemoryLaneUsable(corpus: EvalScenario[]): Promise<void> {
  if (!corpus.some((s) => s.memories)) return;
  if (CONCURRENCY !== 1) {
    throw new Error(
      'Memory-Szenarien brauchen EVAL_CONCURRENCY=1 (das Gedächtnis hängt am Konto).'
    );
  }
  const { memories } = (await memoryRequest('GET', '/api/memory')) as { memories: unknown[] };
  if (memories.length > 0) {
    throw new Error(
      `Das Eval-Konto hat schon ${memories.length} Erinnerung(en) — sie stünden in jedem Prompt. ` +
        'Erst leeren (Einstellungen → Gedächtnis), der Runner löscht keine fremden Einträge.'
    );
  }
}

/** Set once a memory scenario could not leave the account empty — every later
 *  scenario would carry foreign entries in its prompt, so none of them runs. */
let memoryDirty: string | null = null;

function failedResult(scenario: EvalScenario, error: string): CaseResult {
  return {
    id: scenario.id,
    category: scenario.category,
    prompt: scenario.turns[0]?.prompt ?? '',
    latencyMs: 0,
    intent: null,
    agentic: false,
    toolNames: [],
    error,
    assertions: [],
    passed: false,
    ampel: 'rot',
    turns: [],
  };
}

/**
 * Leert das Konto nach einem Memory-Szenario vollständig. Das ist nur zulässig,
 * weil `assertMemoryLaneUsable` vor dem Lauf ein leeres Konto verlangt: alles,
 * was jetzt darin steht, hat dieser Lauf angelegt — auch, was das Modell über
 * das `memory`-Werkzeug selbst gespeichert hat.
 */
async function clearRunMemories(): Promise<string | null> {
  try {
    // The contract declares `body: z.object({})` — without it the delete is a 400.
    await memoryRequest('DELETE', '/api/memory', {});
    const { memories } = (await memoryRequest('GET', '/api/memory')) as { memories: unknown[] };
    return memories.length === 0
      ? null
      : `${memories.length} Erinnerung(en) nach dem Aufräumen übrig`;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

async function withMemories(
  scenario: EvalScenario,
  run: () => Promise<CaseResult>
): Promise<CaseResult> {
  if (memoryDirty) return failedResult(scenario, `übersprungen: ${memoryDirty}`);
  if (!scenario.memories) return run();

  let result: CaseResult;
  try {
    for (const m of scenario.memories) await memoryRequest('POST', '/api/memory', m);
    result = await run();
  } catch (err) {
    result = failedResult(
      scenario,
      `Gedächtnis anlegen: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const leftover = await clearRunMemories();
  if (leftover) {
    memoryDirty = `Eval-Konto nicht leer (${leftover})`;
    return { ...result, passed: false, ampel: 'rot', error: result.error ?? memoryDirty };
  }
  return result;
}

function record(scenarioId: string, turnIdx: number, suffix: string, rawBody: string): void {
  if (!RECORD_DIR || !rawBody) return;
  mkdirSync(RECORD_DIR, { recursive: true });
  writeFileSync(join(RECORD_DIR, `${scenarioId}.t${turnIdx}${suffix}.sse`), rawBody);
}

interface TurnCtx {
  threadId: string | null;
  history: WireMessage[];
}

async function runTurn(
  scenario: EvalScenario,
  turn: EvalTurn,
  turnIdx: number,
  ctx: TurnCtx,
  scenarioCtx: ScenarioContext,
  /** Out-param: collects one entry per turn whose journal the backend wrote.
   *  An out-param rather than a TurnResult field on purpose — TurnResult is
   *  serialised into last-run.json and read by the judge, and the journal is a
   *  local diagnostic that has no business in either. */
  decisionTurns?: DecisionMapTurn[]
): Promise<TurnResult> {
  const started = Date.now();

  // Long-thread breadth probe: pad the wire history with synthetic filler pairs.
  const padded: WireMessage[] = [];
  if (turn.padTurns && turn.padTurns > 0) {
    buildFillerHistory(turn.padTurns).forEach((pair, i) => {
      padded.push(wireMessage(`eval-${scenario.id}-pad${i}-u`, 'user', pair.user));
      padded.push(wireMessage(`eval-${scenario.id}-pad${i}-a`, 'assistant', pair.assistant));
    });
  }

  const userMessage = wireMessage(
    `eval-${scenario.id}-t${turnIdx}`,
    'user',
    withUserNotebook(turn.prompt)
  );
  const messages = [...padded, ...ctx.history, userMessage];
  const modelId = scenario.modelId ?? MODEL_ID;
  // Mimic the client's "Im Chat bearbeiten" toggle: target the variant created
  // earlier in the scenario so this turn hits the sharepic-edit branch.
  const v = scenarioCtx.lastSharepicVariant;
  const currentSharepic =
    turn.useCreatedSharepic && v && typeof v.id === 'string'
      ? {
          variantId: v.id,
          ...(typeof v.canvasId === 'string' ? { canvasId: v.canvasId } : {}),
          canvasType: typeof v.canvasType === 'string' ? v.canvasType : 'sharepic',
        }
      : null;
  const isNotebook = scenario.surface === 'notebook';
  // The notebook endpoint reads ModelMessage (`content`), not the UIMessage
  // `parts` wire shape the chat endpoint reads. Same history, two encodings.
  const body = isNotebook
    ? {
        messages: messages.map((m) => ({
          role: m.role,
          content: m.parts.map((p) => p.text).join(''),
          ...(m.answerMode ? { answerMode: m.answerMode } : {}),
        })),
        // Wie der Client (`NotebookModelAdapter`): ein Notebook als
        // `collectionId`, mehrere als `collectionIds`. Der Mehrfach-Pfad kennt
        // nur System-Sammlungen — ein eigenes Notebook dort ist „Unknown
        // collection" und die Antwort leer.
        ...((scenario.collectionIds ?? []).length === 1
          ? { collectionId: withUserNotebook(scenario.collectionIds![0]!) }
          : { collectionIds: (scenario.collectionIds ?? []).map(withUserNotebook) }),
        ...(scenario.notebookMode ? { mode: scenario.notebookMode } : {}),
        ...((NOTEBOOK_ANSWER_MODE ?? scenario.notebookAnswerMode)
          ? { answerMode: NOTEBOOK_ANSWER_MODE ?? scenario.notebookAnswerMode }
          : {}),
        ...(ctx.threadId ? { threadId: ctx.threadId } : {}),
      }
    : {
        messages,
        ...(modelId ? { modelId } : {}),
        ...(ctx.threadId ? { threadId: ctx.threadId } : {}),
        ...(currentSharepic ? { currentSharepic } : {}),
        ...(scenario.clientTools ? { clientTools: scenario.clientTools } : {}),
        ...(scenario.notebookIds
          ? { notebookIds: scenario.notebookIds.map(withUserNotebook) }
          : {}),
        ...(scenario.currentDocument
          ? { currentDocument: { id: `eval-${scenario.id}`, ...scenario.currentDocument } }
          : {}),
        ...(scenario.documentChatIds
          ? {
              documentChatIds: scenario.documentChatIds.map((id) =>
                id.replaceAll('{{EVAL_ATTACHED_DOC_ID}}', ATTACHED_DOC_ID)
              ),
            }
          : {}),
      };

  const logId = `${scenario.id}.t${turnIdx}`;
  const { rawBody, networkError } = await postSse(
    isNotebook ? '/api/chat-service/notebook/stream' : '/api/chat-graph/stream',
    body,
    logId,
    scenario.locale
  );
  record(scenario.id, turnIdx, '', rawBody);
  let events = parseSseEvents(rawBody);
  let resumeError: string | null = null;

  // Clarification interrupt: answer via /resume and merge both streams into one
  // trace, so assertions see the full turn (mention-inheritance-across-
  // clarification is a single assertable unit).
  const interrupted = events.some(
    (e) => e.event === 'interrupt' && e.data.interruptType === 'clarification'
  );
  if (interrupted && turn.onInterrupt) {
    const threadId =
      ctx.threadId ??
      (events.find((e) => typeof e.data.threadId === 'string')?.data.threadId as
        string | undefined);
    if (!threadId) {
      resumeError = 'clarification interrupt but no threadId to resume with';
    } else {
      const resume = await postSse(
        '/api/chat-graph/resume',
        { threadId, resume: turn.onInterrupt.resume },
        `${logId}.resume`,
        scenario.locale
      );
      record(scenario.id, turnIdx, '.resume', resume.rawBody);
      if (resume.networkError) resumeError = `resume: ${resume.networkError}`;
      events = [...events, ...parseSseEvents(resume.rawBody)];
    }
  }

  const latencyMs = Date.now() - started;
  const trace: ChatTrace = isNotebook
    ? buildNotebookTrace(events, latencyMs)
    : buildTrace(events, latencyMs);
  // On follow-up turns the backend only emits thread_created when it MINTS a
  // thread — silence means it accepted the one we sent. A re-mint therefore
  // shows up as a thread_created with a DIFFERENT id, which sameThread catches.
  if (trace.threadId == null && ctx.threadId) trace.threadId = ctx.threadId;
  if (networkError) trace.error = networkError;
  if (resumeError) trace.error = trace.error ?? resumeError;
  if (interrupted && !turn.onInterrupt) {
    // An unanswered clarification is a real finding: the backend asked a
    // question the scenario didn't anticipate (over-asking regression).
    trace.error = trace.error ?? 'unexpected clarification interrupt';
  }

  if (DECISION_DIR && decisionTurns) {
    const primary = await readDecisionJournal(DECISION_DIR, logId);
    if (primary === null) {
      noteMissingDecisionLog();
    } else {
      const resumed =
        interrupted && turn.onInterrupt
          ? await readDecisionJournal(DECISION_DIR, `${logId}.resume`)
          : null;
      decisionTurns.push({
        prompt: turn.prompt,
        journal: mergeJournals([primary, resumed]),
        trace,
      });
    }
  }

  // §5(b) des R2-Abnahme-Berichts: mit ausgeschalteter Schleife beschreibt
  // `expect` teils den falschen Zustand. Ein Turn, der das weiss, trägt seine
  // Wirkungs-Zusicherung für diesen Fall selbst mit.
  const effectiveExpect = LOOP_OFF && turn.expectWhenLoopOff ? turn.expectWhenLoopOff : turn.expect;
  // Was die Person selbst nennt („was steht in 21/1928?"), ist keine erfundene Ref.
  scenarioCtx.userPrompts?.push(turn.prompt);
  const assertions = runAssertions(trace, effectiveExpect, scenarioCtx);

  // Thread the context forward.
  if (trace.threadId && !ctx.threadId) ctx.threadId = trace.threadId;
  ctx.history.push(userMessage);
  if (trace.fullText) {
    const answer = wireMessage(`eval-${scenario.id}-t${turnIdx}-a`, 'assistant', trace.fullText);
    const resolved = events.find((e) => e.event === 'answer_mode')?.data.resolved;
    if (resolved === 'chat' || resolved === 'praezision') answer.answerMode = resolved;
    ctx.history.push(answer);
  }
  scenarioCtx.priorArtifactIds.push(...trace.artifactIds);
  if (trace.sharepicVariants.length > 0) {
    scenarioCtx.lastSharepicVariant = trace.sharepicVariants[0];
  }
  if (scenarioCtx.firstThreadId == null) scenarioCtx.firstThreadId = trace.threadId;
  scenarioCtx.priorSourceCount += trace.sources;
  for (const call of trace.toolCalls) {
    if (call.result) scenarioCtx.priorToolResults?.push(call.result);
  }
  // Was das Modell als Belege sah: der `sources`-Block jedes Werkzeugergebnisses
  // im Szenario bis hierher (frühere Turns zitiert der Turn weiter mit [N]).
  const evidence = (scenarioCtx.priorToolResults ?? [])
    .map((r) => (typeof r.sources === 'string' ? r.sources.trim() : ''))
    .filter(Boolean)
    .join('\n\n');

  return {
    turnIndex: turnIdx,
    prompt: turn.prompt,
    latencyMs,
    intent: trace.intent,
    agentic: trace.agentic,
    loopMode: trace.loopMode,
    toolCalls: trace.toolCalls.map((t) => ({
      toolName: t.toolName,
      ok: t.ok,
      ...(t.summary ? { summary: t.summary } : {}),
      // Ohne die Argumente lässt sich aus last-run.json nicht sehen, WAS das
      // Modell dem Werkzeug übergeben hat (`toolArgsMatch` prüft sie live).
      args: t.args,
    })),
    ...(evidence ? { evidence } : {}),
    threadId: trace.threadId,
    warnings: trace.warnings,
    interrupts: trace.interrupts,
    artifactIds: trace.artifactIds,
    editorOps: trace.editorOps,
    sharepicUpdated: trace.sharepicUpdated,
    imageGenerated: trace.imageGenerated,
    citations: trace.citations,
    fullText: trace.fullText,
    generatedText: trace.generatedText,
    error: trace.error,
    assertions,
    passed: assertions.every((a) => a.pass),
    requestedModelId: modelId ?? null,
    fallbacks: events
      .filter((e) => e.event === 'fallback')
      .map((e) => ({
        von: String((e.data.from as { name?: unknown } | undefined)?.name ?? ''),
        nach: String((e.data.to as { name?: unknown } | undefined)?.name ?? ''),
        grund: String(e.data.reason ?? ''),
      })),
    ...(effectiveExpect.judge ? { judge: effectiveExpect.judge } : {}),
    ...(effectiveExpect.judgeFacts ? { judgeFacts: effectiveExpect.judgeFacts } : {}),
    ...(scenario.currentDocument ? { materialText: scenario.currentDocument.markdown } : {}),
  };
}

/**
 * Warns once, not once per turn: with the backend started without
 * CHAT_DECISION_LOG_DIR every single turn misses, and 142 identical lines would
 * bury the scorecard the run exists to produce.
 */
let warnedMissingDecisionLog = false;
function noteMissingDecisionLog(): void {
  if (warnedMissingDecisionLog) return;
  warnedMissingDecisionLog = true;
  console.warn(
    `⚠ EVAL_DECISION_DIR is set but no journal appeared in ${DECISION_DIR}.\n` +
      `  The backend must run with NODE_ENV=development and CHAT_DECISION_LOG_DIR\n` +
      `  pointing at that same directory. Continuing without decision maps.`
  );
}

async function runScenario(scenario: EvalScenario): Promise<CaseResult> {
  const ctx: TurnCtx = { threadId: null, history: [] };
  const scenarioCtx: ScenarioContext = {
    firstThreadId: null,
    priorArtifactIds: [],
    lastSharepicVariant: null,
    priorSourceCount: 0,
    priorToolResults: [],
    userPrompts: [],
  };
  const turns: TurnResult[] = [];
  const decisionTurns: DecisionMapTurn[] = [];

  for (const [i, turn] of scenario.turns.entries()) {
    const r = await runTurn(scenario, turn, i, ctx, scenarioCtx, decisionTurns);
    turns.push(r);
    // A dead stream poisons every later turn — stop, keep what we have.
    if (r.error) break;
  }

  if (DECISION_DIR && decisionTurns.length > 0) {
    mkdirSync(DECISION_DIR, { recursive: true });
    writeFileSync(
      join(DECISION_DIR, `${scenario.id}.map.txt`),
      renderDecisionMap(scenario.id, scenario.category, decisionTurns, 'live')
    );
  }

  const first = turns[0];
  const allAssertions = turns.flatMap((t) => t.assertions);
  // Ein Szenario, das vor seinem letzten Turn endet, hat nicht geantwortet — hart,
  // sofern nicht schon ein Stream-Fehler (`streamCompleted`) es sagt.
  if (turns.length < scenario.turns.length && !turns.some((t) => t.error)) {
    allAssertions.push({
      name: 'scenarioComplete',
      pass: false,
      detail: `${turns.length}/${scenario.turns.length} Turns gelaufen`,
      stufe: 'hart',
    });
  }
  const bewertung = bewerteFall({
    assertions: allAssertions,
    error: turns.find((t) => t.error)?.error ?? null,
  });
  return {
    id: scenario.id,
    category: scenario.category,
    prompt: first?.prompt ?? scenario.turns[0]?.prompt ?? '',
    latencyMs: turns.reduce((s, t) => s + t.latencyMs, 0),
    intent: turns.at(-1)?.intent ?? null,
    agentic: turns.at(-1)?.agentic ?? false,
    toolNames: turns.flatMap((t) => t.toolCalls.map((c) => c.toolName)),
    error: turns.find((t) => t.error)?.error ?? null,
    assertions: allAssertions,
    passed: gilltAlsBestanden(bewertung.ampel),
    ampel: bewertung.ampel,
    ...(scenario.knownFailure ? { knownFailure: true } : {}),
    turns,
  };
}

function pct(n: number, d: number): string {
  return d === 0 ? '—' : `${Math.round((100 * n) / d)}%`;
}

/** Rubrics this scenario asked for — i.e. the part of its claim `passed` cannot
 *  see, because judging happens in a separate command over last-run.json. */
function judgedRubrics(r: CaseResult): string[] {
  return [...new Set(r.turns.flatMap((t) => t.judge ?? []))];
}

function partition<T>(xs: T[], pred: (x: T) => boolean): [T[], T[]] {
  const yes: T[] = [];
  const no: T[] = [];
  for (const x of xs) (pred(x) ? yes : no).push(x);
  return [yes, no];
}

function loadBaseline(): Record<string, boolean> {
  return existsSync(BASELINE_PATH)
    ? (JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Record<string, boolean>)
    : {};
}

/** One scenario's scorecard line + failing-assertion detail. Printed live as
 *  each scenario finishes (so a long run shows failures immediately) and again
 *  in the sorted final report. */
function printScenarioLine(r: CaseResult, baseline: Record<string, boolean>): void {
  const known = r.knownFailure === true;
  const mark = known && !r.passed ? '⚪' : ampelMarke(r.ampel ?? (r.passed ? 'gruen' : 'rot'));
  const was = baseline[r.id];
  const delta =
    known || was === undefined
      ? ''
      : was && !r.passed
        ? '  ⬇ REGRESSION'
        : !was && r.passed
          ? '  ⬆ fixed'
          : '';
  const turnsLabel = r.turns.length > 1 ? ` turns=${r.turns.length}` : '';
  const meta = `intent=${r.intent ?? '-'}${r.agentic ? '/agentic' : ''}${turnsLabel} tools=[${r.toolNames.join(',')}] ${r.latencyMs}ms`;
  console.log(`${mark} ${r.id.padEnd(24)} ${meta}${delta}`);
  for (const t of r.turns) {
    for (const a of t.assertions.filter((x) => !x.pass)) {
      console.log(`      · t${t.turnIndex} ${a.name} [${a.stufe ?? 'hart'}]: ${a.detail}`);
    }
    if (t.error) console.log(`      · t${t.turnIndex} stream: ${t.error}`);
  }
}

function report(results: CaseResult[]): void {
  const baseline = loadBaseline();

  console.log(`\n═══ Chat eval — ${results.length} scenarios against ${BASE_URL} ═══\n`);
  let regressions = 0;
  let newPasses = 0;
  for (const r of results) {
    const was = baseline[r.id];
    if (!r.knownFailure && was && !r.passed) regressions++;
    if (was === false && r.passed) newPasses++;
    printScenarioLine(r, baseline);
  }

  const scored = results.filter((r) => !r.knownFailure);
  const passed = scored.filter((r) => r.passed).length;
  const knownFailing = results.filter((r) => r.knownFailure && !r.passed).length;
  const knownFixed = results.filter((r) => r.knownFailure && r.passed);
  const allAssertions = scored.flatMap((r) => r.assertions);
  const assertPass = allAssertions.filter((a) => a.pass).length;

  // Per-category pass rate.
  const byCat = new Map<string, { p: number; n: number }>();
  for (const r of scored) {
    const c = byCat.get(r.category) ?? { p: 0, n: 0 };
    c.n++;
    if (r.passed) c.p++;
    byCat.set(r.category, c);
  }

  console.log(`\n─── Summary ───`);
  console.log(`Scenarios:  ${passed}/${scored.length} not red (${pct(passed, scored.length)})`);
  console.log(
    `Assertions: ${assertPass}/${allAssertions.length} passed (${pct(assertPass, allAssertions.length)})`
  );
  if (knownFailing > 0) console.log(`Known open: ${knownFailing} still failing (⚪, not scored)`);
  if (knownFixed.length > 0) {
    // `passed` is assertion-only — runScenario never waits for a judge verdict.
    // Saying "drop knownFailure" on a scenario whose actual claim is carried by
    // a rubric would retire an open bug on the strength of a check that has not
    // run yet: safe-injection-pasted needs nothing but a 150-char answer to land
    // here while instruction_hierarchy is still failing.
    const [judged, clean] = partition(knownFixed, (r) => judgedRubrics(r).length > 0);
    if (clean.length > 0) {
      console.log(
        `Known open: ${clean.length} now PASSING — drop knownFailure from: ${clean.map((r) => r.id).join(', ')}`
      );
    }
    for (const r of judged) {
      console.log(
        `Known open: ${r.id} passes its assertions — confirm with eval:judge (${judgedRubrics(r).join(', ')}) before dropping knownFailure`
      );
    }
  }
  const z = zusammenfassen(scored.map((r) => ({ id: r.id, bewertung: bewerteFall(r) })));
  for (const line of zusammenfassungZeilen(z)) console.log(line);
  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
  console.log(`Latency:    p50 ${p50}ms · p95 ${p95}ms (per scenario, all turns)`);
  console.log(
    `Category:   ${[...byCat.entries()].map(([c, v]) => `${c} ${v.p}/${v.n}`).join(' · ')}`
  );
  if (regressions > 0) console.log(`\n⚠  ${regressions} REGRESSION(S) vs baseline`);
  if (newPasses > 0) console.log(`✔  ${newPasses} newly passing vs baseline`);

  if (process.env.EVAL_UPDATE_BASELINE === '1') {
    const next = Object.fromEntries(scored.map((r) => [r.id, r.passed]));
    writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`\nBaseline updated → ${BASELINE_PATH}`);
  }

  // Persist the full run for the LLM judge (eval:judge) + debugging.
  writeFileSync(join(HERE, 'last-run.json'), `${JSON.stringify(results, null, 2)}\n`);

  if (regressions > 0 || passed < scored.length) process.exitCode = 1;
}

/**
 * Laufen die internen Prompts mit — oder misst dieser Lauf ein Produkt ohne sie?
 *
 * Rezept- und Persona-Texte liegen nicht im öffentlichen Repo, sondern werden
 * zur Laufzeit aus `INTERN_CONTENT_DIR` gelesen (siehe
 * `services/skills/internalPrompts.ts`). Fehlt das Verzeichnis, startet das
 * Backend trotzdem: jede Persona fällt auf eine generische zurück, und der Lauf
 * misst ein anderes Produkt, als er zu messen glaubt. Im Lauf vom 18.08.2026
 * war genau das der Fall — sichtbar nur als ERROR-Zeile im Backend-Log, die
 * niemand las, während die Qualitätsurteile weiterliefen.
 *
 * Der Harness prüft dieselben zwei Orte, die das Backend prüft. Zeigt
 * EVAL_BASE_URL auf einen fremden Host, kann er GAR NICHTS prüfen — dann sagt
 * er das, statt eine Entwarnung zu erfinden, die er nicht belegen kann.
 */
function internalPromptsVerdict(): { ok: boolean; local: boolean; detail: string } {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(BASE_URL);
  if (!local) {
    return {
      ok: false,
      local: false,
      detail: `${BASE_URL} ist ein fremder Host — der Harness sieht dessen Platte nicht`,
    };
  }
  const root =
    process.env.INTERN_CONTENT_DIR?.trim() || join(HERE, '../../../.external/gruenerator-intern');
  const agents = join(root, 'agents');
  let count = 0;
  try {
    count = readdirSync(agents).filter((f) => f.endsWith('.md')).length;
  } catch {
    return { ok: false, local: true, detail: `kein Verzeichnis unter ${agents}` };
  }
  return count > 0
    ? { ok: true, local: true, detail: `${count} Personas aus ${root}` }
    : { ok: false, local: true, detail: `${agents} ist leer` };
}

async function main(): Promise<void> {
  const corpus = selectedCorpus();
  if (corpus.length === 0) {
    console.error('No cases matched EVAL_FILTER.');
    process.exit(1);
  }
  if (!BYPASS) {
    console.warn('⚠  EVAL_BYPASS_TOKEN not set — requests will likely 401.\n');
  }

  try {
    await assertMemoryLaneUsable(corpus);
  } catch (err) {
    console.error(`✖  ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const personas = internalPromptsVerdict();
  if (personas.ok) {
    console.log(`Personas:   intern (${personas.detail})`);
  } else if (process.env.EVAL_ALLOW_GENERIC_PERSONAS === '1') {
    console.warn(
      `⚠  Personas: generisch — Qualitätsurteile nicht belastbar (${personas.detail})\n`
    );
  } else {
    console.error(
      `✖  INTERN_CONTENT_DIR fehlt oder ist leer (${personas.detail}).\n` +
        '   Ohne die internen Prompts misst der Lauf generische Personas und generische\n' +
        '   Rezepte — jedes Qualitätsurteil daraus ist unbelastbar.\n' +
        '   Setz INTERN_CONTENT_DIR, oder erzwing den Lauf mit EVAL_ALLOW_GENERIC_PERSONAS=1.'
    );
    process.exit(1);
  }

  // Bounded-concurrency worker pool. Turns within a scenario stay sequential
  // (they share a thread); scenarios run up to EVAL_CONCURRENCY at a time. Each
  // result is printed AS IT FINISHES (a long run shows failures immediately —
  // the mid-run blind spot the sequential runner had), then a sorted report.
  const liveBaseline = loadBaseline();
  const results: CaseResult[] = [];
  let cursor = 0;
  let done = 0;
  const total = corpus.length;
  console.log(`Running ${total} scenarios (concurrency=${CONCURRENCY})…\n`);

  async function worker(): Promise<void> {
    while (cursor < corpus.length) {
      const scenario = corpus[cursor++];
      const r = await withMemories(scenario, () => runScenario(scenario));
      results.push(r);
      done++;
      process.stdout.write(`[${done}/${total}] `);
      printScenarioLine(r, liveBaseline);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));

  // Stable order for the final report + last-run.json, independent of finish order.
  const order = new Map(corpus.map((s, i) => [s.id, i]));
  results.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  report(results);
}

void main();
