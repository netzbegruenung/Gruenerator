/**
 * `tabelle_auswerten`: das Modell lässt eine angehängte Tabelle rechnen.
 *
 * Zwei Orte, ein Werkzeug. Kann der Client Python (Web, Desktop), läuft der
 * Code im Browser: das Freigabe-Gate fragt die Person, danach hält `wrapTools`
 * den Aufruf im `clientToolGate`, `pandasComputeNode` erzeugt den Code aus dem
 * `auftrag`, der Zug pausiert mit einem `run_python`-Interrupt, Pyodide rechnet,
 * und die Fortsetzung (`clientToolResume`) macht aus dem Ergebnis das
 * tool-result. Kann er es nicht (App, alte Desktop-Builds), rechnet `execute`
 * nach derselben Freigabe in der Melious-Sandbox (`meliousCodeSandbox.ts`) —
 * gleicher Codegen, gleiche Prüfung, gleiches Ergebnis. Fehler gehen in beiden
 * Fällen als Ergebnis zurück, damit das Modell mit präzisiertem Auftrag nachlegt.
 */
import { computePayloadSchema } from '@gruenerator/contracts';
import { capComputeFiles, capFigures, parseComputeResult } from '@gruenerator/shared/python';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { pandasComputeNode } from '../../../agents/langgraph/ChatGraph/nodes/pandasComputeNode.js';
import {
  isMeliousSandboxConfigured,
  runInMeliousSandbox,
  SandboxInputTooLargeError,
  type SandboxInputFile,
} from '../../../services/codeSandbox/meliousCodeSandbox.js';
import { createLogger } from '../../../utils/logger.js';
import {
  getThreadAttachments,
  getThreadTabularFiles,
} from '../services/attachmentPersistenceService.js';
import { isTabularAttachment } from '../services/attachmentProcessingService.js';
import { persistComputeAssets } from '../services/computeAssetStorage.js';
import { hasBrokenComputeValues } from '../services/computeResultSanity.js';
import { verifyComputeResult } from '../services/computeResultVerifier.js';

import { EndgueltigerWerkzeugFehler, werkzeugFehler } from './toolFailure.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { LoopClientTool } from '../services/agenticLoop/clientToolRegistry.js';
import type { PersistedStep } from '../services/agenticLoop/types.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const log = createLogger('TabelleAuswerten');

export const TABELLE_AUSWERTEN_TOOL = 'tabelle_auswerten';
const RUN_PYTHON_CLIENT_TOOL = 'run_python';

const MAX_ERROR_CHARS = 1500;
/** Original plus zwei Wiederholungen. Serverseitig gezählt: jede Fortsetzung
 *  baut frische Loop-Guards, die den Verlauf vor der Pause nicht kennen. */
const MAX_FAILED_RUNS = 3;
const MAX_OUTPUT_CHARS = 4000;
/**
 * Reist mit jedem Erfolg im tool-result (für den Planer) und im Nutzlast-Block
 * des Split-Writers (`toolOutcome.ts`), der weder die Werkzeugbeschreibung noch
 * das tool-result sieht. Live (#5043) nannte die Antwort Namen, die in keiner
 * Ausgabe standen, und schrieb „2114.23 EUR"; am 27.10.2026 behauptete sie
 * „in diesem Jahr" über eine Summe aller Jahre.
 */
export const TABELLE_ANTWORTREGEL =
  'Schreibe nur, was in `ergebnis` steht: keine Namen, Listen, Zuordnungen oder Zahlen, die dort fehlen, und keinen Zeitraum oder Filter, den das Ergebnis nicht nennt — fehlt etwas, rufe tabelle_auswerten mit präzisiertem auftrag erneut auf. Zahlen und Daten in deutscher Schreibweise (2.114,23 €, 31.01.2004).';

export const tabelleAuswertenInputSchema = z.object({
  auftrag: z
    .string()
    .min(3)
    .max(500)
    .describe('Was berechnet, gefiltert oder ausgefüllt werden soll — in eigenen Worten'),
  modus: z
    .enum(['auswerten', 'ausfuellen'])
    .default('auswerten')
    .describe('„auswerten" für Zahlen und Listen, „ausfuellen" um die Datei selbst zu befüllen'),
});

/**
 * Can the client finish a `tabelle_auswerten` turn? Old web bundles and shipped
 * desktop builds declare `run_python` but never run a client tool after an
 * approval resume — the turn would stall after „Einmal erlauben". New clients
 * announce the capability additively as `tabelle_auswerten` in `clientTools`.
 */
export function clientCanUseTabularToolFrom(
  clientTools: readonly string[] | null | undefined
): boolean {
  return (
    clientTools != null &&
    clientTools.includes(TABELLE_AUSWERTEN_TOOL) &&
    clientTools.includes(RUN_PYTHON_CLIENT_TOOL)
  );
}

/**
 * Does the browser run the code? Only a client that runs Python AND resumes a
 * client tool after an approval. Everyone else gets the server sandbox.
 */
export function tabelleRunsInClient(
  state: Pick<ChatGraphState, 'clientCanRunPython' | 'clientCanUseTabularTool'>
): boolean {
  return Boolean(state.clientCanRunPython && state.clientCanUseTabularTool);
}

/**
 * Single source of truth for "is the tool available this turn": the catalog
 * mounts it, the routing stage sends the turn into the loop, and the prompt
 * mentions it under exactly this condition (plus the loop). Needs a signed-in
 * user (approval gate) and somewhere to run the code: the browser, or the
 * server sandbox when Melious is configured.
 */
export function isTabelleAuswertenMountable(
  state: Pick<
    ChatGraphState,
    'hasTabularAttachment' | 'clientCanRunPython' | 'clientCanUseTabularTool' | 'enabledTools'
  > & {
    agentConfig?: { userId?: string | null | undefined } | null;
  }
): boolean {
  return Boolean(
    state.hasTabularAttachment &&
    (tabelleRunsInClient(state) || isMeliousSandboxConfigured()) &&
    state.agentConfig?.userId != null &&
    state.enabledTools?.[TABELLE_AUSWERTEN_TOOL] !== false
  );
}

const TOOL_DESCRIPTION = `Wertet die angehängte Tabelle (Excel/CSV) aus: erzeugt Python-Code und lässt ihn rechnen. Liefert die Ausgabe (\`ergebnis\`), erzeugte Dateien und den Code.

NUTZE WENN eine Antwort aus den Tabellendaten berechnet werden muss — jede Summe, jeder Durchschnitt, jede Zählung, Filterung, Sortierung, Datumslogik, das Ausfüllen der Datei (\`modus: "ausfuellen"\`) oder eine neue Datei aus den Tabellendaten (Export, anderes Format wie eine Kalenderdatei .ics). Rechne NIE selbst aus dem Tabellentext und schreibe NIE einen Python-Block in die Antwort.

Rufe es direkt auf — die Freigabe fragt das System selbst ab. Bitte nie im Text um Bestätigung und kündige den Aufruf nie nur an.

Bei einem Fehler (\`error\`) oder einem berechtigten \`hinweis\` der Plausibilitätsprüfung rufe es mit einem präzisierten \`auftrag\` erneut auf (z. B. mit dem richtigen Spaltennamen) — höchstens zweimal. Hat die Person die Ausführung abgelehnt, antworte ohne Rechnung aus dem Kontext und sag deutlich, dass die Zahlen nicht berechnet wurden.`;

export interface TabelleServerCtx {
  state: ChatGraphState;
  sse: SSEWriter;
  threadId: string | null;
}

/**
 * Without `server` the tool only ever runs in the browser (the client-tool gate
 * holds it before `execute`). With it, `execute` computes in the sandbox; the
 * runs of this turn live in the closure, so the retry cap and the correction
 * round see them like the browser path sees its persisted steps.
 */
export function makeTabelleAuswertenTool(server?: TabelleServerCtx): Tool {
  const runs: PersistedStep[] = [];
  return tool({
    description: TOOL_DESCRIPTION,
    inputSchema: tabelleAuswertenInputSchema,
    execute: async (input, options) => {
      if (!server) return { error: 'tabelle_auswerten wird nie direkt ausgeführt.' };
      const userId = server.state.agentConfig?.userId;
      if (!userId) return { error: 'Ohne Anmeldung kann nicht gerechnet werden.' };
      const args = input as Record<string, unknown>;
      const result = await runTabelleOnServer({
        ...server,
        userId,
        args,
        priorSteps: runs,
        abortSignal: options.abortSignal ?? null,
      });
      runs.push({ toolCallId: options.toolCallId, toolName: TABELLE_AUSWERTEN_TOOL, args, result });
      return result;
    },
  });
}

/** Ein gelaufener, gescheiterter Code — eine Ablehnung trägt keinen. */
function failedRunOf(step: PersistedStep): { code: string; error: string } | null {
  if (step.toolName !== TABELLE_AUSWERTEN_TOOL) return null;
  const result = step.result as { error?: unknown; code?: unknown } | null;
  return typeof result?.error === 'string' && typeof result.code === 'string'
    ? { code: result.code, error: result.error }
    : null;
}

/** Der jüngste gescheiterte Lauf dieses Zuges — sein Code und Fehler gehen in die Korrektur. */
function lastFailedRun(priorSteps: PersistedStep[]): { code: string; error: string } | null {
  const last = [...priorSteps].reverse().find((step) => step.toolName === TABELLE_AUSWERTEN_TOOL);
  return last ? failedRunOf(last) : null;
}

/**
 * Die Tabellen-Anhänge, aus denen der Codegen Spalten und Beispielzeilen liest.
 * Im ersten Zug eines Threads liegen sie noch nicht im Zustand, und eine grosse
 * Tabelle ist vektorisiert (`attachmentContext` genullt) — die Freigabe-
 * Fortsetzung stellt genau diesen Zustand wieder her (live 27.10.2026,
 * T06_buchungen_500.xlsx: „Missing question or table context"). Seit die
 * Anhänge beim Pausieren gespeichert werden, stehen sie am Thread.
 */
async function threadAttachmentsForCodegen(
  state: ChatGraphState,
  threadId: string | null
): Promise<ChatGraphState['threadAttachments']> {
  const current = state.threadAttachments ?? [];
  const hasTable = current.some(
    (a) => !a.isImage && a.extractedText && isTabularAttachment(a.name, a.mimeType)
  );
  if (hasTable || !threadId) return current;
  try {
    const stored = await getThreadAttachments(threadId);
    return stored.length > 0 ? stored : current;
  } catch (err) {
    log.warn(
      `[Tabelle] Thread-Anhänge nicht ladbar (Thread ${threadId}): ${err instanceof Error ? err.message : String(err)}`
    );
    return current;
  }
}

function clientErrorOf(result: unknown): string {
  if (result != null && typeof result === 'object' && 'error' in result) {
    const error = (result as { error: unknown }).error;
    if (typeof error === 'string' && error.trim()) return error;
  }
  return 'Die Berechnung lieferte kein gültiges Ergebnis.';
}

async function generateTabelleCode({
  state,
  args,
  priorSteps,
  threadId,
  signal,
}: {
  state: ChatGraphState;
  args: Record<string, unknown>;
  priorSteps: PersistedStep[];
  threadId: string | null;
  signal?: AbortSignal | null;
}): Promise<{ code: string } | { error: string }> {
  const auftrag = typeof args.auftrag === 'string' ? args.auftrag.trim() : '';
  if (!auftrag) return { error: 'Der Auftrag fehlt.' };
  if (priorSteps.filter((step) => failedRunOf(step) != null).length >= MAX_FAILED_RUNS) {
    return { error: 'Nicht mehr erneut versuchen — antworte ohne Rechnung und sag das.' };
  }
  const mode = args.modus === 'ausfuellen' ? ('fill' as const) : ('analyze' as const);
  const failed = lastFailedRun(priorSteps);

  // Der Codegen liest die Frage aus der letzten Nutzernachricht — dort steht
  // hier der Auftrag des Modells, nicht der Turn-Text der Person.
  const codegenState: ChatGraphState = {
    ...state,
    threadAttachments: await threadAttachmentsForCodegen(state, threadId),
    messages: [...(state.messages ?? []), { role: 'user', content: auftrag }],
  };
  const { pythonCode, computeFailed } = await pandasComputeNode(codegenState, {
    mode,
    ...(failed ? { previousCode: failed.code, previousError: failed.error } : {}),
    ...(signal && { signal }),
  });
  if (computeFailed) return { error: 'Code konnte nicht erzeugt werden.' };
  if (!pythonCode) return { error: 'Diese Frage lässt sich nicht aus der Tabelle berechnen.' };
  return { code: pythonCode };
}

interface TabelleRunOutcome {
  toolResult: Record<string, unknown>;
  ok?: false;
  classifiedStatePatch?: Partial<ChatGraphState>;
}

/** Aus dem Ergebnis eines Laufs (Browser oder Sandbox) das Werkzeugergebnis. */
async function finishTabelleRun({
  code,
  result,
  args,
  question,
  sse,
  userId,
  threadId,
}: {
  code: string;
  result: unknown;
  args: Record<string, unknown>;
  question: string | null;
  sse: SSEWriter;
  userId: string;
  threadId: string | null;
}): Promise<TabelleRunOutcome> {
  const parsed = computePayloadSchema.safeParse(result);
  if (!parsed.success) {
    const error = clientErrorOf(result).slice(0, MAX_ERROR_CHARS);
    log.info(`[Tabelle] Lauf gescheitert (Thread ${threadId}): ${error.slice(0, 200)}`);
    return { toolResult: { error, code }, ok: false };
  }
  if (hasBrokenComputeValues(parsed.data)) {
    const error =
      `Der Code lief durch, aber das Ergebnis enthält nan/leere Werte — vermutlich falsche Spaltenwahl oder fehlendes dropna(). Ausgabe: ${parsed.data.summary}`.slice(
        0,
        MAX_ERROR_CHARS
      );
    return { toolResult: { error, code }, ok: false };
  }

  // Asset-URLs mintet NUR der Server (sie werden als <img>/<a> gerendert) —
  // was der Client mitschickt, fällt weg; die base64-Dateien wandern auf die
  // Platte, die Nachricht trägt danach nur kleine, authentifizierte URLs.
  const { figureUrls: _figureUrls, fileAssets: _fileAssets, ...clientSafe } = parsed.data;
  // Plausibel aussehend, aber falsch (falsche Spalte summiert)? Der Hinweis
  // geht ins Ergebnis, das Modell entscheidet über einen präzisierten Neuaufruf.
  // Beim Ausfüllen ist die Datei das Ergebnis — dort gibt es nichts zu prüfen.
  const [payload, hinweis] = await Promise.all([
    persistComputeAssets(userId, clientSafe),
    args.modus === 'ausfuellen'
      ? null
      : verifyComputeResult({
          question,
          auftrag: typeof args.auftrag === 'string' ? args.auftrag : '',
          code,
          entries: parsed.data.entries,
        }),
  ]);
  sse.send('compute', { compute: payload });

  const dateien = (payload.fileAssets ?? payload.files ?? []).map((f) => f.name);
  return {
    toolResult: {
      ergebnis: payload.summary.slice(0, MAX_OUTPUT_CHARS),
      dateien,
      code,
      antwortregel: TABELLE_ANTWORTREGEL,
      ...(hinweis
        ? {
            hinweis: `Plausibilitätsprüfung: ${hinweis} Ist das Ergebnis falsch, rufe tabelle_auswerten mit einem präzisierten auftrag erneut auf.`,
          }
        : {}),
    },
    classifiedStatePatch: { computedResult: payload, computedResultFresh: true },
  };
}

/**
 * The tables the sandbox stages, in the browser's order: the thread's stored
 * files first (`df` is the first of them), then this turn's uploads the thread
 * does not hold yet — with a standing approval the tool runs before the turn
 * writes its rows.
 */
async function sandboxInputFiles(
  state: ChatGraphState,
  threadId: string | null
): Promise<SandboxInputFile[] | null> {
  let stored: SandboxInputFile[] = [];
  if (threadId) {
    try {
      stored = await getThreadTabularFiles(threadId);
    } catch (err) {
      log.warn(
        `[Tabelle] Gespeicherte Tabellen nicht ladbar (Thread ${threadId}): ${err instanceof Error ? err.message : String(err)}`
      );
      return null;
    }
  }
  const names = new Set(stored.map((f) => f.name));
  const fromTurn = (state.turnTabularTexts ?? [])
    .filter((t) => t.data && !names.has(t.name))
    .map((t) => ({ name: t.name, mimeType: t.mimeType ?? '', data: t.data as string }));
  return [...stored, ...fromTurn];
}

/** Sandbox output in the browser's result shape (`run_python` in clientTools.ts). */
function computeResultOf(run: Awaited<ReturnType<typeof runInMeliousSandbox>>): unknown {
  if (!run.ok || (!run.stdout.trim() && run.figures.length === 0 && run.files.length === 0)) {
    return { error: run.error || 'Die Ausführung lieferte keine Ausgabe.' };
  }
  const compute = parseComputeResult('Tabellen-Berechnung', run.stdout);
  const figures = capFigures(run.figures);
  const files = capComputeFiles(run.files);
  return {
    ...compute,
    ...(figures.length > 0 && { figures }),
    ...(files.length > 0 && { files }),
  };
}

async function runTabelleOnServer({
  state,
  sse,
  threadId,
  userId,
  args,
  priorSteps,
  abortSignal,
}: TabelleServerCtx & {
  userId: string;
  args: Record<string, unknown>;
  priorSteps: PersistedStep[];
  abortSignal: AbortSignal | null;
}): Promise<Record<string, unknown>> {
  const generated = await generateTabelleCode({
    state,
    args,
    priorSteps,
    threadId,
    signal: abortSignal,
  });
  if ('error' in generated) return generated;
  const { code } = generated;

  const files = await sandboxInputFiles(state, threadId);
  if (files === null) {
    return { error: 'Die Tabellen dieses Chats sind gerade nicht ladbar.' };
  }
  if (files.length === 0) {
    return {
      error: 'Die Tabelle liegt auf dem Server nicht vor — bitte die Datei erneut anhängen.',
    };
  }
  let result: unknown;
  try {
    result = computeResultOf(await runInMeliousSandbox(code, files));
  } catch (err) {
    if (err instanceof SandboxInputTooLargeError) {
      // Kein Defekt: ein neuer Versuch ändert an der Größe nichts.
      throw new EndgueltigerWerkzeugFehler(
        werkzeugFehler({
          art: 'nicht_verfuegbar',
          ursache: err.message,
          befund:
            'Auf diesem Gerät lassen sich nur kleinere Tabellen berechnen, im Browser auch größere',
          naechsterSchritt:
            'Antworte ohne Rechnung aus dem Tabellenauszug, sag deutlich, dass die Werte nicht berechnet sind, und empfiehl die Web-Version',
        })
      );
    }
    log.warn(
      `[Tabelle] Sandbox nicht erreichbar (Thread ${threadId}): ${err instanceof Error ? err.message : String(err)}`
    );
    return { error: 'Die Berechnung auf dem Server ist gerade nicht erreichbar.' };
  }
  // Abgeschrieben (Zeitlimit): kein compute-Event in einen Zug, dem das
  // Modell schon das Scheitern gemeldet hat.
  if (abortSignal?.aborted) return { error: 'Die Berechnung hat zu lange gedauert.', code };

  const outcome = await finishTabelleRun({
    code,
    result,
    args,
    question: state.lastUserTextNoMentions ?? null,
    sse,
    userId,
    threadId,
  });
  if (outcome.classifiedStatePatch) Object.assign(state, outcome.classifiedStatePatch);
  return outcome.toolResult;
}

export const tabelleAuswertenClientTool: LoopClientTool = {
  loopToolName: TABELLE_AUSWERTEN_TOOL,
  clientToolName: RUN_PYTHON_CLIENT_TOOL,
  runsInClient: tabelleRunsInClient,
  async resolve({ state, args, priorSteps, threadId, signal }) {
    const generated = await generateTabelleCode({
      state,
      args,
      priorSteps,
      threadId,
      signal: signal ?? null,
    });
    return 'error' in generated ? generated : { clientArgs: { code: generated.code } };
  },
  async toToolResult({ threadId, stored, result, sse, userId }) {
    return finishTabelleRun({
      code: typeof stored.clientArgs.code === 'string' ? stored.clientArgs.code : '',
      result,
      args: stored.args,
      question: stored.classifiedState.lastUserTextNoMentions ?? null,
      sse,
      userId,
      threadId,
    });
  },
};
