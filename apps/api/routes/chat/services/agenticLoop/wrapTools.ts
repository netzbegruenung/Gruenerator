/**
 * Wraps an AI-SDK ToolSet with the cross-cutting concerns every agentic-loop
 * tool needs, so individual tool definitions stay focused on their own logic:
 *
 *   - guard checks (per-tool failure cap, total-failure budget, duplicate call)
 *     BEFORE execution — a guarded call returns an `{ error }` result the model
 *     sees and self-corrects on, instead of executing;
 *   - `tool_step_start` / `tool_step_result` SSE so the UI renders a real tool
 *     card per call (replacing the intent-fabricated card);
 *   - error containment: a thrown/timed-out tool becomes an `{ error }` result
 *     fed back to the model (OpenWebUI's self-correction rule) — the loop never
 *     dies on a single tool failure;
 *   - a per-call timeout;
 *   - a safety-net truncation of the model-facing payload so a huge tool result
 *     (e.g. an MCP blob in Phase 2) can't blow the context window; and
 *   - step recording for persistence.
 *
 * The wrapper never changes a tool's `inputSchema`/`description`; it only
 * decorates `execute`.
 */
import { startWorkTimer, type PersonWait } from '../../../../services/chat/personWait.js';
import { recordDecision } from '../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../utils/logger.js';
import {
  beschreibeWurf,
  EndgueltigerWerkzeugFehler,
  klassifiziereWurf,
} from '../../agents/toolFailure.js';

import { LOOP_CLIENT_TOOLS } from './clientToolRegistry.js';
import { truncateResultForModel, wasShortened } from './truncate.js';
import { readMcpResult, TURN_ABORTABLE_TOOLS, type PersistedStep } from './types.js';

import type { McpResultImage } from '../../../../services/mcp/UserMCPClient.js';
import type { SSEWriter } from '../sseHelpers.js';
import type { AskHumanGate } from './askHumanGate.js';
import type { ClientToolGate } from './clientToolGate.js';
import type { ToolLoopGuards } from './loopGuards.js';
import type { ToolActivity } from './toolActivity.js';
import type { ToolApprovalGate } from './toolApprovalGate.js';
import type { ToolImages } from './toolImages.js';
import type { ToolSet } from 'ai';

const log = createLogger('agenticTools');

/**
 * Ein lokaler Beobachtungspunkt um die Werkzeugausführung — die Naht, an der
 * Eval-Attrappen, Kostenrechnung und (später) eine `enabledTools`-Policy
 * ansetzen, ohne den Wrapper selbst weiter aufzublähen.
 *
 * Bewusst NUR lokale Handler: LobeHubs Vorbild kennt zusätzlich eine
 * Webhook-Zustellung, die Serialisierbarkeit erzwingt (dort der Grund für zwei
 * getrennte `beforeToolCall`-Ereignistypen, weil eine `mock`-Funktion keine
 * Serialisierung überlebt). Diese Anforderung holen wir uns nicht ins Haus.
 *
 * Ein von einem Guard geblockter Aufruf feuert KEINEN Hook: er hat nicht
 * stattgefunden — dieselbe Begründung, aus der er auch keine Karte und keinen
 * persistierten Schritt bekommt (siehe `wrappedExecute`). Ein Kosten-Hook, der
 * geblockte Aufrufe mitzählt, liefert falsche Zahlen.
 */
export interface ToolHooks {
  /** Läuft NACH der Guard-Kette und VOR `tool_step_start`. Ruft ein Handler
   *  `mock(result)`, wird `execute` übersprungen und das übergebene Ergebnis
   *  wie ein echtes behandelt (Karte, Persistenz und Rückgabe an das Modell
   *  laufen unverändert weiter). Nur der erste `mock`-Aufruf zählt. */
  beforeToolCall?: (event: {
    toolName: string;
    args: Record<string, unknown>;
    stepId: string;
    mock: (result: unknown) => void;
  }) => void | Promise<void>;
  /** Läuft für JEDEN ausgeführten Aufruf — auch für einen fehlgeschlagenen
   *  (`ok: false`) und für einen attrappierten (`mocked: true`). */
  afterToolCall?: (event: {
    toolName: string;
    args: Record<string, unknown>;
    stepId: string;
    result: unknown;
    ok: boolean;
    mocked: boolean;
    durationMs: number;
  }) => void;
  /** Nur wenn das Werkzeug GEWORFEN hat oder abgeschrieben wurde — nicht bei
   *  einem regulär zurückgegebenen `{ error }` (das ist `afterToolCall` mit
   *  `ok: false`). `timedOut` ist ein eigenes Feld, weil ein Timeout hier den
   *  Abbruch des WARTENS meint: das Werkzeug läuft weiter (siehe `withTimeout`). */
  onToolCallError?: (event: {
    toolName: string;
    args: Record<string, unknown>;
    stepId: string;
    error: string;
    timedOut: boolean;
  }) => void;
}

/** Enge eigene Grenze für `beforeToolCall`: der einzige Hook, auf den gewartet
 *  wird (er kann attrappieren), also der einzige, der den Loop aufhalten
 *  könnte. Läuft er darüber, wird das Werkzeug ganz normal ausgeführt.
 *  Ein über `composeToolHooks` zusammengesetzter Hook läuft seine Mitglieder
 *  NACHEINANDER innerhalb dieses einen Budgets — es ist geteilt, nicht je
 *  Mitglied neu vergeben. */
const BEFORE_HOOK_TIMEOUT_MS = 500;

/**
 * Felder, die ein Werkzeugergebnis nur für die Hooks trägt.
 *
 * `uiCard` ist die Ausnahme von „nur Hooks": strukturierte Zeilen für die Karte
 * im Chat (`bundestag`, `parlament_lesen`, `bundestag_reden`) — Filter, Refs, Titel, Zähler. Das
 * Modell hat dieselben Dinge schon als Text in `sources`; die Karte soll sie
 * nicht ein zweites Mal im Kontext kosten.
 *
 * Sie gehen an Karte, persistierten Schritt und `afterToolCall` — aber NICHT an
 * das Modell: `rerankDegraded` ist eine Aussage über unsere Infrastruktur, nicht
 * über die Fundstellen, und ein Planer, der sie liest, fängt an, sie in der
 * Antwort zu erklären. Der persistierte Schritt bleibt bewusst ROH (Karte,
 * Fehlersuche) — gestrippt wird an zwei Stellen, die je einen eigenen Weg zum
 * Modell haben: hier für die Antwort des laufenden Aufrufs, und in
 * `mcpReplay.ts`s `shortValue` für den späteren Turn-Replay desselben
 * persistierten Schritts (`buildToolObservationReplay`).
 */
const INTERNAL_RESULT_FIELDS: readonly string[] = ['rerankDegraded', 'uiCard'];

export function stripInternalFields<T>(output: T): T {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return output;
  const record = output as Record<string, unknown>;
  if (!INTERNAL_RESULT_FIELDS.some((field) => field in record)) return output;
  const copy = { ...record } as T;
  for (const field of INTERNAL_RESULT_FIELDS) delete (copy as Record<string, unknown>)[field];
  return copy;
}

/** Splits the images off a connector result: they must reach neither the card nor the persisted step. */
function detachModelImages(output: unknown): { output: unknown; images: McpResultImage[] } {
  if (!output || typeof output !== 'object' || !('modelImages' in output)) {
    return { output, images: [] };
  }
  const { modelImages, ...rest } = output as { modelImages: McpResultImage[] };
  return { output: rest, images: modelImages };
}

/**
 * `refs` wiederholt die Zeilen eines `notebook_quellen`-list/rank-Ergebnisses
 * (`results`/`ranking`) als eine Zeile je Quelle, Titel gekappt, höchstens
 * 50 Zeilen. Passen die Zeilen unter `maxChars`, sieht das Modell nur sie und
 * `refs` bleibt dem Replay späterer Turns (`mcpReplay.ts`). Passen sie nicht,
 * machte `truncateResultForModel` daraus eine abgeschnittene Vorschau und die
 * hinteren Quellen kämen nie an (#3590) — dann bekommt das Modell `refs` statt
 * der Zeilen, ungekürzt, weil der Erzeuger es schon begrenzt hat.
 */
// `refs` ist für `notebook_quellen` reserviert: ein anderes Werkzeug mit `refs` verlöre es
// hier still aus dem laufenden Turn.
const REFS_FIELD = 'refs';
const ROWS_REPEATED_BY_REFS: readonly string[] = ['results', 'ranking'];
const REFS_EXEMPT: ReadonlySet<string> = new Set(['sources', REFS_FIELD]);

export const DEFAULT_MAX_RESULT_CHARS = 6000;

/**
 * Harte Obergrenze für ein Werkzeugergebnis am Modell. Kein Budget — weder der
 * Tabelle in `toolResultBudgets.ts` noch `maxResultChars` — liegt darüber: ein
 * entgleistes Werkzeug (MCP-Server, der Megabytes liefert) wird hier gekürzt,
 * auch wenn es ein großes Budget hat. Entschieden 29.10.2026 mit 30.000; auf
 * 32.000 gehoben, weil einzeiliger JSON-Text eines Konnektors in voller Kappe
 * (25.000) serialisiert ~31.200 Zeichen hat — die Decke soll nur ein entgleistes
 * Werkzeug treffen, nie gewollten Inhalt.
 */
export const MAX_TOOL_RESULT_CHARS = 32_000;

export function resultForModel(output: unknown, maxChars: number): unknown {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return truncateResultForModel(output, maxChars);
  }
  const { [REFS_FIELD]: refs, ...rows } = output as Record<string, unknown>;
  if (typeof refs !== 'string') return truncateResultForModel(output, maxChars);
  const lean = truncateResultForModel(rows, maxChars) as Record<string, unknown>;
  if (!wasShortened(lean)) return lean;
  const compact: Record<string, unknown> = { ...rows, [REFS_FIELD]: refs };
  for (const field of ROWS_REPEATED_BY_REFS) delete compact[field];
  return truncateResultForModel(compact, maxChars, REFS_EXEMPT);
}

/**
 * Beobachtende Hooks sind Fire-and-Forget: eine Ausnahme darf den Turn nicht
 * kippen. Die Rückgabe ist `void` typisiert, das hindert einen Handler aber
 * nicht daran, `async` zu sein — eine abgelehnte Zusage käme dann als
 * unbeobachtete Rejection zurück, deshalb wird auch darauf geprüft.
 */
function fireAndForget(hookName: string, run: () => unknown): void {
  try {
    const returned = run();
    if (returned && typeof (returned as { then?: unknown }).then === 'function') {
      void (returned as Promise<unknown>).catch((err: unknown) => {
        log.warn(`[ToolHook] ${hookName} abgelehnt: ${err instanceof Error ? err.message : err}`);
      });
    }
  } catch (err) {
    log.warn(`[ToolHook] ${hookName} geworfen: ${err instanceof Error ? err.message : err}`);
  }
}

/**
 * Fasst mehrere `ToolHooks` zu einem zusammen, damit ein Aufrufer, der zwei
 * unabhängige Beobachter braucht (z. B. Kostenrechnung + Rerank-Warnung),
 * nicht von Hand einen Umschlag schreibt, der einen fehlschlagenden Beobachter
 * den zweiten mitreißen lassen könnte.
 *
 * Jedes vorhandene Hook-Mitglied läuft für ALLE übergebenen `ToolHooks` in
 * Reihenfolge, jeder Aufruf einzeln abgesichert — ein werfender oder
 * abgelehnter Beobachter beendet nicht die Kette, sondern wird geloggt und
 * übersprungen. `afterToolCall`/`onToolCallError` laufen über `fireAndForget`
 * wie am einzelnen Aufrufpunkt in `wrappedExecute`; `beforeToolCall` wird dort
 * hingegen ECHT awaitet (Attrappen-Semantik), deshalb hier sequenziell mit
 * eigenem try/catch statt Fire-and-Forget.
 */
export function composeToolHooks(...hooks: ReadonlyArray<ToolHooks | undefined>): ToolHooks {
  const present = hooks.filter((h): h is ToolHooks => h != null);
  const composed: ToolHooks = {};

  const befores = present
    .map((h) => h.beforeToolCall)
    .filter((fn): fn is NonNullable<ToolHooks['beforeToolCall']> => fn != null);
  if (befores.length > 0) {
    composed.beforeToolCall = async (event) => {
      for (const fn of befores) {
        try {
          await fn(event);
        } catch (err) {
          log.warn(
            `[ToolHook] composed beforeToolCall geworfen: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }
    };
  }

  const afters = present
    .map((h) => h.afterToolCall)
    .filter((fn): fn is NonNullable<ToolHooks['afterToolCall']> => fn != null);
  if (afters.length > 0) {
    composed.afterToolCall = (event) => {
      for (const fn of afters) fireAndForget('afterToolCall', () => fn(event));
    };
  }

  const onErrors = present
    .map((h) => h.onToolCallError)
    .filter((fn): fn is NonNullable<ToolHooks['onToolCallError']> => fn != null);
  if (onErrors.length > 0) {
    composed.onToolCallError = (event) => {
      for (const fn of onErrors) fireAndForget('onToolCallError', () => fn(event));
    };
  }

  return composed;
}

export interface WrapToolsContext {
  sse: SSEWriter;
  guards: ToolLoopGuards;
  /** Called once per executed (or guard-blocked) tool call, in order. */
  recordStep: (step: PersistedStep) => void;
  /** Per tool-call execution timeout (ms). */
  perCallTimeoutMs: number;
  /** Zähler der laufenden Aufrufe. Der Motor hängt seine Stillstands-Uhr daran:
   *  ein laufendes Werkzeug blockiert den Stream legitim und darf nicht als
   *  hängende Lane gelten. Ohne diesen Haken bleibt die Uhr einfach stumm. */
  toolActivity?: ToolActivity;
  /** Eigene Frist je Werkzeug, für Werkzeuge, deren ehrliche Laufzeit die
   *  allgemeine übersteigt — siehe `toolCallTimeoutMs`. `null` ⇒ `perCallTimeoutMs`. */
  perCallTimeoutFor?: (toolName: string) => number | null;
  /** Internal structured tools exempt from the near-duplicate heuristic
   *  (same reasoning as the `serverNameFor`-based MCP skip) — see
   *  NEAR_DUPLICATE_EXEMPT_TOOLS. */
  nearDuplicateExemptTools?: ReadonlySet<string>;
  /** Optional display title for the tool card (else the tool name is shown). */
  titleFor?: (toolName: string) => string | undefined;
  /** Optional MCP/connector server label for the tool card. */
  serverNameFor?: (toolName: string) => string | undefined;
  /** Character index into the final answer text at the moment a tool call
   *  STARTS — persisted as `PersistedStep.textOffset` so thread reload can
   *  interleave text segments and tool cards in the live order. */
  getTextOffset?: () => number;
  /** Safety-net cap on the serialized model-facing result. Default {@link DEFAULT_MAX_RESULT_CHARS}. */
  maxResultChars?: number;
  /**
   * Eigenes Budget je Werkzeug, für Werkzeuge, die ihr Material selbst
   * begrenzen und deshalb ganz ankommen müssen. `null` ⇒ `maxResultChars`.
   * Gedeckelt auf {@link MAX_TOOL_RESULT_CHARS}.
   */
  resultBudgetFor?: (toolName: string) => number | null;
  /** Optional. Nicht gesetzt ⇒ Verhalten unverändert (es wird nichts
   *  zusätzlich awaitet). */
  hooks?: ToolHooks;
  /** Freigabe-Gate. Nicht gesetzt ⇒ jeder Aufruf läuft wie bisher durch. */
  approvalGate?: Pick<ToolApprovalGate, 'hold'> &
    Partial<Pick<ToolApprovalGate, 'refusal' | 'wouldHold' | 'defer'>>;
  /** Rückfrage-Gate für `ask_human`. Nicht gesetzt ⇒ der Aufruf wird wie ein
   *  gewöhnliches Tool ausgeführt (und liefert nur den defensiven Stub). */
  askGate?: Pick<AskHumanGate, 'hold'>;
  /** Gate für Browser-Werkzeuge (`check_sharepic`). Nicht gesetzt ⇒ der Aufruf
   *  läuft als gewöhnliches Tool (und liefert nur den defensiven Stub). */
  clientToolGate?: Pick<ClientToolGate, 'hold'>;
  /** Collects images of a connector result for the model. Nicht gesetzt ⇒ sie entfallen. */
  toolImages?: Pick<ToolImages, 'add'>;
}

function isErrorResult(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    (value as { error?: unknown }).error != null
  );
}

/** Die Rückfrage eines Werkzeugs, das seine Freigabe selbst beschreibt. */
type ApprovalPreviewFn = (
  args: Record<string, unknown>
) => Promise<{ args: Record<string, unknown> } | { error: string }>;

/** Their refusals name meetings and boards of the person; those never reach a log. */
const UNLOGGED_ERROR_TOOLS: ReadonlySet<string> = new Set([
  'kalender_lesen',
  'meetings_lesen',
  'meeting_aufgaben_uebernehmen',
  'meeting_teilen',
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
]);

/** One-line German summary for the tool card. */
function summarize(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const r = result as Record<string, unknown>;
  if (typeof r.error === 'string') return r.error;
  if (Array.isArray(r.results)) return `${r.results.length} Ergebnisse`;
  if (typeof r.resultCount === 'number') return `${r.resultCount} Ergebnisse`;
  if (Array.isArray(r.examples)) return `${r.examples.length} Beispiele`;
  // `cloud_files`: ohne diese beiden Zeilen meldete jede Wolke-Auflistung nur
  // „ok" — die Logzeile verschwieg also genau das, was man wissen muss, wenn
  // eine Antwort danach behauptet, es liege nichts vor.
  if (typeof r.connectionCount === 'number') {
    return `${r.connectionCount} Verbindung${r.connectionCount === 1 ? '' : 'en'}`;
  }
  if (typeof r.entryCount === 'number') return `${r.entryCount} Einträge`;
  // `text_uebersetzen`: Zielsprache und die bezahlten Zeichen sind das, was
  // man in der Logzeile wissen will.
  if (typeof r.uebersetzung === 'string' && typeof r.zielsprache === 'string') {
    return `Übersetzung nach ${r.zielsprache}${typeof r.zeichen === 'number' ? ` (${r.zeichen} Zeichen)` : ''}`;
  }
  // `notebooks`: search liefert Antwort + Zitate, get ein Detailobjekt, die
  // Karten-Aktionen eine Bestätigungsanfrage — alle drei sagten sonst nur „ok".
  if (typeof r.answer === 'string' && typeof r.resultCount === 'number') {
    return `Antwort mit ${r.resultCount} Zitat${r.resultCount === 1 ? '' : 'en'}`;
  }
  if (r.needsConfirmation === true) return 'Bestätigung angefordert';
  if (r.notebook && typeof r.notebook === 'object') {
    const nb = r.notebook as { name?: unknown; documentCount?: unknown };
    if (typeof nb.name === 'string') {
      return typeof nb.documentCount === 'number'
        ? `Notebook „${nb.name}" (${nb.documentCount} Dokumente)`
        : `Notebook „${nb.name}"`;
    }
  }
  // `groups`: get liefert ein Detailobjekt — sonst hieße es nur „ok".
  if (r.group && typeof r.group === 'object') {
    const g = r.group as { name?: unknown; contentCount?: unknown };
    if (typeof g.name === 'string') {
      return typeof g.contentCount === 'number'
        ? `Projekt „${g.name}" (${g.contentCount} Inhalte)`
        : `Projekt „${g.name}"`;
    }
  }
  // `recurring_tasks`: get liefert ein Detailobjekt — sonst hieße es nur „ok".
  if (r.task && typeof r.task === 'object') {
    const t = r.task as { title?: unknown; recurrenceLabel?: unknown };
    if (typeof t.title === 'string') {
      return typeof t.recurrenceLabel === 'string'
        ? `Aufgabe „${t.title}" (${t.recurrenceLabel})`
        : `Aufgabe „${t.title}"`;
    }
  }
  // `user_agents`: get liefert ein Detailobjekt — sonst hieße es nur „ok".
  if (r.agent && typeof r.agent === 'object') {
    const a = r.agent as { title?: unknown; sharedFromGroup?: unknown };
    if (typeof a.title === 'string') {
      return typeof a.sharedFromGroup === 'string'
        ? `Grünerator-Agent „${a.title}" (aus „${a.sharedFromGroup}")`
        : `Grünerator-Agent „${a.title}"`;
    }
  }
  // `recipes`: get liefert ein Detailobjekt, create/update/add_examples eines mit
  // Beispielzahl — sonst hieße es nur „ok".
  if (r.recipe && typeof r.recipe === 'object') {
    const t = r.recipe as { title?: unknown; source?: unknown; exampleCount?: unknown };
    if (typeof t.title === 'string') {
      if (t.source === 'system') return `Rezept „${t.title}"`;
      return typeof t.exampleCount === 'number'
        ? `Textform „${t.title}" (${t.exampleCount} Beispiele)`
        : `Textform „${t.title}"`;
    }
  }
  // rezept_laden: the card names the recipe; the prompt body stays server-side.
  if (typeof r.titel === 'string' && r.geladen === true) return `Rezept: ${r.titel}`;
  if (r.geladen === false) return 'Rezept nicht verfügbar';
  // memory: the step line names the action, never the saved text — memory is
  // not shown in the chat (it lives in Einstellungen → Erinnerungen).
  if (typeof r.text === 'string') {
    if (r.gespeichert === true) return 'Gemerkt';
    if (r.aktualisiert === true) return 'Aktualisiert';
    if (r.vergessen === true) return 'Vergessen';
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : { value };
}

/** For a connector (MCP) tool, describe what its result ACTUALLY carried — a
 *  bare "ok" hid whether the service returned data or an empty string, which is
 *  the single fact needed to tell "no entries" apart from a broken relay/synth
 *  when a later answer claims "kein Zugriff / keine Einträge". */
function describeMcpContent(output: unknown): string {
  const view = readMcpResult(asRecord(output));
  if (!view.ok) return 'Fehler';
  if (view.content.trim() === '') return 'LEER (0 Zeichen zurückgegeben)';
  const preview = view.content.slice(0, 140).replace(/\s+/g, ' ');
  return `${view.content.length} Zeichen: "${preview}${view.content.length > 140 ? '…' : ''}"`;
}

class ToolTimeoutError extends Error {
  constructor(readonly ms: number) {
    super(`Zeitüberschreitung nach ${ms}ms`);
    this.name = 'ToolTimeoutError';
  }
}

/**
 * Hand-rolled on purpose — do NOT replace this with the AI SDK's
 * `timeout: { toolMs }` (checked against ai@7.0.37, `dist/index.js` ~:2918).
 *
 * `toolMs` is COOPERATIVE, not enforcing: the SDK turns it into
 * `AbortSignal.timeout(ms)`, merges it into the tool's `options.abortSignal`
 * and then plainly awaits the tool. There is no timer racing the await. A tool
 * that never reads the signal runs unbounded.
 *
 * Not one of our tools reads it — none of the `execute` implementations in
 * `agents/searchTools.ts` / `domainTools.ts` / the other catalogs even declares
 * the second `options` parameter. Switching would therefore be a silent no-op
 * that removes the only hard bound on a hung tool call.
 *
 * The enforcement also has to live INSIDE this wrapper, not around it: the
 * rejection is caught below and turned into `{ error }`, which is what makes a
 * timeout count as a tool failure (`noteFailure` → MAX_FAILURES_PER_TOOL),
 * persist via `recordStep`, and close the tool card via `sendResult`. An
 * abort from outside would skip all three and leave the card spinning.
 *
 * `onTimeout` is what makes the abandonment visible to the tool — see the
 * `abandoned` controller at the call site.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  wait: PersonWait | undefined,
  onTimeout?: () => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = startWorkTimer(ms, wait, () => {
      onTimeout?.();
      reject(new ToolTimeoutError(ms));
    });
    promise.then(
      (v) => {
        timer.clear();
        resolve(v);
      },
      (e) => {
        timer.clear();
        reject(e); // roh durchreichen: Status und `cause` sollen den Klassifizierer erreichen
      }
    );
  });
}

type ExecuteFn = (
  input: unknown,
  options: { toolCallId: string; abortSignal?: AbortSignal }
) => Promise<unknown>;

export function wrapToolsForLoop(tools: ToolSet, ctx: WrapToolsContext): ToolSet {
  const maxResultChars = Math.min(
    ctx.maxResultChars ?? DEFAULT_MAX_RESULT_CHARS,
    MAX_TOOL_RESULT_CHARS
  );
  const wrapped: ToolSet = {};
  // Mistral hands out 9-char tool-call ids and can repeat one within a turn.
  // The stepId keys the card, the persisted step and the replay pair; a repeat
  // renders as two message parts with one key, which assistant-ui rejects with
  // "Duplicate key toolCallId-…" and takes the whole message down on reload.
  const usedStepIds = new Set<string>();
  const uniqueStepId = (id: string): string => {
    let candidate = id;
    for (let n = 2; usedStepIds.has(candidate); n++) candidate = `${id}_${n}`;
    usedStepIds.add(candidate);
    return candidate;
  };

  for (const [toolName, toolDef] of Object.entries(tools)) {
    const original = (toolDef as { execute?: ExecuteFn }).execute;
    if (typeof original !== 'function') {
      wrapped[toolName] = toolDef;
      continue;
    }

    const { approvalPreview } = toolDef as { approvalPreview?: ApprovalPreviewFn };
    const title = ctx.titleFor?.(toolName);
    const serverName = ctx.serverNameFor?.(toolName);

    const sendStart = (stepId: string, args: Record<string, unknown>): void => {
      ctx.sse.send('tool_step_start', {
        stepId,
        toolName,
        args,
        ...(title ? { title } : {}),
        ...(serverName ? { serverName } : {}),
      });
    };
    const sendResult = (stepId: string, ok: boolean, result: unknown): void => {
      const summary = summarize(result);
      ctx.sse.send('tool_step_result', {
        stepId,
        toolName,
        ok,
        ...(summary ? { summary } : {}),
        result: asRecord(result),
      });
    };

    const wrappedExecute: ExecuteFn = async (input, options) => {
      const stepId = uniqueStepId(options.toolCallId);
      const args = asRecord(input);
      // MCP connector server title (undefined for internal tools) — persisted so
      // a later turn can identify + replay which server this call hit.
      const server = ctx.serverNameFor?.(toolName);
      const serverMeta = server ? { serverName: server } : {};

      // Guard order is load-bearing. Concurrency runs FIRST because it is a
      // DEFERRAL — this very call is expected back in a later step, so it must
      // leave no trace that would then block it, while `checkDuplicate` at the
      // end of the chain registers the call key on its way through.
      //
      // checkDuplicate is in fact the only guard that mutates state. If an
      // earlier one trips it isn't called, so a blocked call doesn't register —
      // harmless: failure/total caps stay tripped for the turn and maxSteps
      // bounds any spin.
      const block =
        ctx.guards.checkSearchConcurrency(toolName) ??
        ctx.guards.checkFailureCap(toolName) ??
        ctx.guards.checkTotalFailureBudget() ??
        ctx.guards.checkSearchBudget(toolName) ??
        // Connector tools (server != null) and internal structured tools
        // (NEAR_DUPLICATE_EXEMPT_TOOLS) skip the search-tuned near-dup
        // heuristic: structured args collide falsely and corrective retries
        // after a validation error would be wrongly blocked as "too similar".
        ctx.guards.checkDuplicate(toolName, input, {
          skipNearDuplicate: !!server || (ctx.nearDuplicateExemptTools?.has(toolName) ?? false),
        });
      if (block) {
        // No `sendStart`/`sendResult`/`recordStep`, for ANY guard: the tool did
        // not run, so a card claiming it did — captioned with steering text
        // meant for the planner ("Formuliere eine WIRKLICH ANDERE Suche …") — is
        // a false statement about the turn. It also skips `noteCall`, so a blocked
        // call costs neither a search-budget slot nor a failure.
        const verb = block.kind === 'defer' ? 'zurückgestellt' : 'blockiert';
        log.info(`[Tool] ${toolName} ${verb} (${block.guard}) — ${block.modelMessage}`);
        recordDecision('loop.tool_guard', block.guard, {
          because: block.kind,
          inputs: { toolName },
        });
        // `guard` markiert die Absage als Weisung: die Wiederholungs-Nudge in
        // `loopEngine` darf ihr nicht mit „versuch es erneut" widersprechen.
        return { error: block.modelMessage, guard: block.guard };
      }

      // Freigabe-Gate an derselben Stelle und mit derselben Begründung wie ein
      // Guard-Block: der Aufruf hat nicht stattgefunden, also keine Karte, kein
      // Schritt, kein `noteCall`, und die Narration bleibt für den Aufruf
      // stehen, der wirklich läuft. Der Rückgabewert erreicht das Modell in der
      // Regel nicht mehr (das Gate bricht den Zug ab); er ist die harmlose
      // Antwort für ein Geschwister, das den Abbruch noch überholt.
      // Gerade abgelehnt: kein zweites Gate, sondern eine Absage wie ein Guard
      // (`guard` hält die Wiederholungs-Nudge davon ab, „versuch es erneut" zu sagen).
      const refused = ctx.approvalGate?.refusal?.(toolName, stepId);
      if (refused) return { error: refused, guard: 'approval_denied' };

      // Ein Werkzeug, das seine Rückfrage selbst auflöst (`approvalPreview`),
      // legt fest, mit welchen Werten gefragt und nach dem Ja ausgeführt wird.
      // Was es nicht ausführen könnte, lehnt es ohne Karte ab: die Absage läuft
      // dann unten wie ein gewöhnlicher Aufruf (Karte, Schritt, Fehlerzähler),
      // ebenso ein Wurf oder eine Zeitüberschreitung beim Nachsehen. Solange es
      // nachsieht, hält `defer` den Abbruch eines Geschwisters zurück.
      let run = original;
      let heldArgs = args;
      let release: (() => void) | null = null;
      try {
        if (approvalPreview && ctx.approvalGate?.wouldHold?.(toolName)) {
          release = ctx.approvalGate.defer?.() ?? null;
          try {
            const preview = await withTimeout(
              approvalPreview(args),
              ctx.perCallTimeoutFor?.(toolName) ?? ctx.perCallTimeoutMs,
              ctx.sse.personWait
            );
            if ('error' in preview) run = () => Promise.resolve(preview);
            else heldArgs = preview.args;
          } catch (error) {
            run = () => Promise.reject(error);
          }
        }
        if (run === original && ctx.approvalGate?.hold({ toolName, stepId, args: heldArgs })) {
          return { error: 'Warte auf die Freigabe durch die Nutzer*in.' };
        }
      } finally {
        release?.();
      }

      // `ask_human` an derselben Stelle: die Frage hat noch nicht stattgefunden
      // — keine Karte, kein Schritt, kein `noteCall` (die Karte kommt erst im
      // Suspend, mit der Wire-Form der Pre-Loop-Klärung). Der Rückgabewert ist
      // die harmlose Antwort für ein Geschwister, das den Abbruch überholt.
      if (toolName === 'ask_human' && ctx.askGate) {
        ctx.askGate.hold({ stepId, args });
        return { error: 'Warte auf die Antwort der Nutzer*in.' };
      }

      // Browser-Werkzeuge (`LOOP_CLIENT_TOOLS`, z. B. `check_sharepic`) ebenso:
      // der Browser muss erst ausführen, das Ergebnis entsteht in der
      // Fortsetzung. Scheitert das Auflösen, geht der Fehler als gewöhnliches
      // Ergebnis ans Modell und der Zug läuft weiter.
      // `'server'`: dieser Client führt es nicht aus — es läuft hier weiter wie
      // jedes andere Werkzeug.
      if (LOOP_CLIENT_TOOLS.has(toolName) && ctx.clientToolGate) {
        // Das Auflösen ist Arbeit, kein Warten: bei `tabelle_auswerten` steckt der
        // ganze Codegen darin. Ungezählt galt er nach 45 s als stumme Lane (#7181).
        ctx.toolActivity?.begin();
        try {
          const held = await ctx.clientToolGate.hold({ toolName, stepId, args });
          if (held !== 'server') return held ?? { error: 'Warte auf die Darstellung im Browser.' };
        } finally {
          ctx.toolActivity?.end();
        }
      }

      // Captured at tool START (before execution) — the semantics of textOffset.
      const textOffset = ctx.getTextOffset?.();

      // MUSS vor dem Hook-Await gebucht sein: `checkSearchConcurrency` verlässt
      // sich darauf, dass Guard-Kette und `noteCall` EIN synchroner Block sind
      // (siehe Kommentar dort) — parallele Geschwister-Aufrufe eines Model-Steps
      // sehen sich sonst gegenseitig nicht und das Concurrency-Limit greift
      // nicht mehr, sobald ein `beforeToolCall`-Handler konfiguriert ist.
      ctx.guards.noteCall(toolName);

      // Eigener Halter statt einer `let`-Variablen: gesetzt wird in einer
      // Closure, und die Flussanalyse verengt eine solche Variable danach auf
      // ihren Anfangswert.
      const mock: { hit: boolean; result: unknown } = { hit: false, result: null };
      // Nach der Guard-Kette, vor der Karte — ein geblockter Aufruf hat nicht
      // stattgefunden und feuert deshalb keinen Hook. Nur wenn ein Handler
      // gesetzt ist, wird überhaupt gewartet: sonst bliebe das Verhalten nicht
      // identisch zum Stand ohne Hooks.
      const beforeHook = ctx.hooks?.beforeToolCall;
      if (beforeHook) {
        try {
          await withTimeout(
            Promise.resolve(
              beforeHook({
                toolName,
                args,
                stepId,
                mock: (result: unknown) => {
                  // Nur der erste Aufruf zählt; ein späterer (etwa aus einer
                  // Zusage, die nach der Zeitgrenze noch landet) käme ohnehin zu
                  // spät, weil hier bereits weitergelaufen wird.
                  if (mock.hit) return;
                  mock.hit = true;
                  mock.result = result;
                },
              })
            ),
            BEFORE_HOOK_TIMEOUT_MS,
            ctx.sse.personWait
          );
        } catch (err) {
          // Fail-open: ein werfender oder hängender Handler kostet den Turn
          // nichts, das Werkzeug läuft ganz normal. Eine bereits eingetragene
          // Attrappe bleibt gültig — der Handler hat sie entschieden, bevor er
          // umgefallen ist.
          log.warn(
            `[ToolHook] beforeToolCall (${toolName}) fehlgeschlagen: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }

      sendStart(stepId, args);

      let output: unknown;
      // A timed-out call is ABANDONED, not cancelled: `withTimeout` stops
      // waiting, the tool itself runs on. For a retrieval tool that is merely
      // wasteful; for a GENERATION tool it produces a second reality. Live on
      // 02.08.2026 a `create_pdf` written off after 20s finished 45s later, wrote
      // its document and pushed a `document_created` card into a turn whose model
      // had been told twice that the call failed — and whose answer then claimed
      // success it could not know about. This signal is how a tool can tell; the
      // generation tools check it immediately before they commit anything.
      const abandoned = new AbortController();
      // Nur für den Hook: ein GEWORFENES bzw. abgeschriebenes Werkzeug, nicht
      // ein regulär zurückgegebenes `{ error }`.
      let thrown: { error: string; timedOut: boolean } | null = null;
      const startedAt = Date.now();
      // Am Verzweigungspunkt eingefroren: eine Attrappe, die nach dem
      // 500-ms-Timeout doch noch aus der hängenden Zusage eintrifft, kippt
      // `mock.hit` DANACH auf true — der Aufruf lief dann aber echt, und
      // `afterToolCall` darf ihn nicht rückwirkend als attrappiert melden.
      const usedMock = mock.hit;
      if (usedMock) {
        output = mock.result;
      } else {
        // Umschliesst NUR die Ausfuehrung, und im `finally`, damit auch der
        // Zeitueberschreitungs-Pfad herunterzaehlt: bliebe der Zaehler stehen,
        // waere die Stillstands-Uhr der Werkzeugphase fuer den Rest des Zuges
        // taub.
        ctx.toolActivity?.begin();
        try {
          const timeoutMs = ctx.perCallTimeoutFor?.(toolName) ?? ctx.perCallTimeoutMs;
          // Only opted-in tools also see the turn signal (see
          // TURN_ABORTABLE_TOOLS): it carries more than Stop — the approval/ask
          // gates and the hard cap — and would abort sibling calls such as
          // create_document mid-commit. Everyone else stays timeout-only. The
          // timeout aborts with a `TimeoutError` reason so a tool can tell
          // "time limit" from "user stopped".
          const toolSignal =
            options.abortSignal && TURN_ABORTABLE_TOOLS.has(toolName)
              ? AbortSignal.any([options.abortSignal, abandoned.signal])
              : abandoned.signal;
          output = await withTimeout(
            Promise.resolve(run(input, { ...options, abortSignal: toolSignal })),
            timeoutMs,
            ctx.sse.personWait,
            () => abandoned.abort(new DOMException('Tool call timed out', 'TimeoutError'))
          );
        } catch (err) {
          if (err instanceof EndgueltigerWerkzeugFehler) {
            // Kein Absturz, sondern „geht hier nicht": fertige Meldung, als
            // Weisung markiert (keine Wiederholungs-Nudge), kein Fehler-Hook.
            output = { ...err.fehler, guard: 'endgueltig' };
          } else {
            const message = beschreibeWurf(err);
            const timedOut = err instanceof ToolTimeoutError;
            thrown = { error: message, timedOut };
            // Das Modell bekommt Ursache, Befund und nächsten Schritt; der Hook
            // (GlitchTip) behält die rohe Meldung.
            output = klassifiziereWurf(err, {
              timedOut,
              timeoutMs: err instanceof ToolTimeoutError ? err.ms : null,
            });
          }
        } finally {
          ctx.toolActivity?.end();
        }
      }
      const { output: withoutImages, images } = detachModelImages(output);
      output = withoutImages;
      if (images.length > 0) await ctx.toolImages?.add(options.toolCallId, toolName, images);
      const durationMs = Date.now() - startedAt;

      ctx.guards.noteCompletion(toolName);
      const ok = !isErrorResult(output);
      if (!ok) ctx.guards.noteFailure(toolName, input);

      // Per-tool backend visibility: every tool outcome (internal OR MCP) is
      // now logged, so a failing connector call (e.g. Tally "no workspace")
      // shows up in the server logs instead of vanishing into the single
      // end-of-turn `steps=N` line. Failures log at WARN with the error text.
      const outcomeDetail =
        (UNLOGGED_ERROR_TOOLS.has(toolName) ? undefined : summarize(output)) ??
        (ok ? 'ok' : 'Fehler');
      // Bei Konnektoren dazu die Namen der Argumente (nie die Werte, die können
      // persönliche Daten tragen) und die Dauer: ob ein langsamer Aufruf an
      // fehlenden Parametern lag, stand sonst nirgends (#6456).
      const serverTag = server
        ? ` server="${server}" args=[${Object.keys(args).join(',')}] ${durationMs}ms`
        : '';
      if (ok) {
        // Connector tools log their real content size + preview (not just "ok"),
        // so an empty-but-successful call is unmistakable in the backend.
        const detail = server ? describeMcpContent(output) : outcomeDetail;
        log.info(`[Tool] ${toolName}${serverTag} ok — ${detail}`);
      } else {
        // Die Karte ist der einzige Weg zur Person: `sendResult(ok=false)` unten,
        // dazu `ok: false` im Schritt, damit der Fehlschlag den Reload ueberlebt.
        // Ein zusaetzliches `mcp_tool_error` fuer Konnektor-Aufrufe stand hier bis
        // 01.09.2026 und hat nie ein Client gelesen (#3095).
        log.warn(`[Tool] ${toolName}${serverTag} FEHLER — ${outcomeDetail}`);
      }

      ctx.recordStep({
        toolCallId: stepId,
        toolName,
        args,
        result: asRecord(output),
        // Only the failure is written; absence means ok (see PersistedStep.ok).
        ...(ok ? {} : { ok: false as const }),
        ...serverMeta,
        ...(textOffset != null && { textOffset }),
      });
      sendResult(stepId, ok, output);

      const errorHook = ctx.hooks?.onToolCallError;
      if (errorHook && thrown) {
        const failure = thrown;
        fireAndForget('onToolCallError', () =>
          errorHook({ toolName, args, stepId, error: failure.error, timedOut: failure.timedOut })
        );
      }
      const afterHook = ctx.hooks?.afterToolCall;
      if (afterHook) {
        fireAndForget('afterToolCall', () =>
          afterHook({
            toolName,
            args,
            stepId,
            result: output,
            ok,
            mocked: usedMock,
            durationMs,
          })
        );
      }

      // Model-facing payload only — the full result already went to the card /
      // persisted step above, and the hooks above have seen the internal fields.
      const budget = Math.min(
        ctx.resultBudgetFor?.(toolName) ?? maxResultChars,
        MAX_TOOL_RESULT_CHARS
      );
      return resultForModel(stripInternalFields(output), budget);
    };

    wrapped[toolName] = { ...toolDef, execute: wrappedExecute } as ToolSet[string];
  }

  return wrapped;
}
