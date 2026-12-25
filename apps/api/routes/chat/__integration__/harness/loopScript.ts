/**
 * A scripted `streamText` for the agentic loop.
 *
 * `loopEngine` already has the seam — `runAgenticLoop(p, deps = defaultDeps)`,
 * and `defaultDeps` is built at module scope from the `streamText`/`generateText`
 * it imports from `ai`. Replacing that import replaces the deps, so the loop can
 * be driven from an integration test WITHOUT threading anything through the
 * 2306-line router or changing production code.
 *
 * The shape a stream must have is small: `{ stream: AsyncIterable<Part> }`,
 * where `drain()` reads `type` / `text` / `error` / `finishReason`. That is the
 * same shape `loopStallGuard.vitest.ts` has been faking since the stall guard
 * landed; this module generalises it and adds recording.
 *
 * WHAT THIS UNLOCKS: the two loop decision points the simulated lane could not
 * reach, because it replaced `streamAgenticResponse` wholesale and the real loop
 * never ran — `loop.synth_verdict` (three SILENT answer substitutions, of which
 * the wire shows only the substitute) and `loop.tool_guard` (calls the loop
 * refused; a call that RAN is already on the wire as `tool_step_start`).
 *
 * WHAT IT DOES NOT DO: reproduce the AI SDK's own step loop. The scripted calls
 * below are executed directly, in order — that is enough for the guards, which
 * read call HISTORY, and deliberately not enough to make any claim about how a
 * real model would have stepped.
 */

import {
  type FlexibleSchema,
  type LanguageModel,
  type ModelMessage,
  type SystemModelMessage,
  type ToolSet,
} from 'ai';

/** A part as `drain()` reads it. `text-delta` is the only one that reaches the user. */
export interface ScriptedPart {
  type: string;
  text?: string;
  error?: unknown;
  finishReason?: string;
}

/** One tool the script asks the loop to execute, in place of the SDK's step loop. */
export interface ScriptedCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface ScriptedResponse {
  /** Shorthand for a single `text-delta`. */
  text?: string;
  /** Full control, for reasoning deltas / errors / finish reasons. */
  parts?: ScriptedPart[];
  /** Executed before the parts stream, in order. Drives the tool guards. */
  calls?: ScriptedCall[];
  /**
   * Start this step's calls together instead of one after another — what the
   * real SDK does within one model step, and the ONLY way to reach
   * `checkSearchConcurrency`, which measures in-flight calls.
   *
   * Deterministic in one specific sense and no further: each wrapped `execute`
   * runs its guard chain and `noteCall` synchronously before its first await, so
   * the order in which the surplus call sees a full counter is fixed. WHICH call
   * is deferred is an await-interleaving artefact — a scenario must assert the
   * NUMBER of deferrals, never the identity of the loser.
   */
  parallel?: boolean;
}

export interface StreamTextRecord {
  modelId: string;
  system: string;
  /** Die Nachrichten, die der Aufruf bekam, als JSON — für „sieht der Schreiber
   *  das Material?" jenseits des Systemprompts. */
  messagesJson: string;
  toolNames: string[];
  /**
   * Was der erste Schritt vom Planer VERLANGT hat — das Ergebnis des ECHTEN
   * `prepareStep` (`buildPrepareStep`) für `stepNumber: 0`, hier gerufen, weil
   * die SDK-Schrittschleife nicht nachgebaut wird.
   *
   * Aufgezeichnet, weil der Unterschied zwischen `'required'` (irgendein
   * Aufruf) und `{type:'tool'}` (dieser hier) sonst nirgends beobachtbar ist:
   * die Entscheidungskarte zeigt nur, WELCHES Werkzeug lief, und im Skript
   * stünde das ohnehin.
   */
  toolChoice: unknown;
  /** The model messages this call received (what the model saw as history). */
  messages: ModelMessage[];
  /**
   * Das `activeTools` des ersten Schritts, neben `toolChoice` aufgezeichnet:
   * der Unterschied zwischen "required über alles" und "required über diese"
   * ist sonst nirgends beobachtbar. `null` = voller Umfang.
   */
  firstStepActiveTools: readonly string[] | null;
  /**
   * What `prepareStep` asks for once the scripted calls have run — the step a
   * real SDK loop would prepare next. Shows a forced follow-up step (an owed
   * artefact after the research) that the single scripted response cannot run.
   */
  afterCallsToolChoice: unknown;
}

export interface LoopScript {
  /** Queue one response per expected `streamText` call, consumed in order. */
  script: (...responses: ScriptedResponse[]) => void;
  calls: StreamTextRecord[];
  /** Tool executions the script drove, in order. */
  toolCalls: { tool: string; result: unknown }[];
  assertScriptsConsumed: () => void;
  reset: () => void;
}

const queue: ScriptedResponse[] = [];

export const loopScript: LoopScript = {
  script(...responses: ScriptedResponse[]): void {
    queue.push(...responses);
  },
  calls: [],
  toolCalls: [],
  /**
   * A queued response nobody consumed means the turn took a different shape
   * than the scenario claims — split vs. unified, or a synth retry that never
   * happened. Without this the scenario pins a path it never took, which is the
   * exact failure the provider stub already guards against one layer up.
   */
  assertScriptsConsumed(): void {
    if (queue.length > 0) {
      throw new Error(
        `${queue.length} scripted streamText response(s) were never consumed — ` +
          `the loop made ${loopScript.calls.length} call(s): ` +
          `${loopScript.calls.map((c) => c.modelId).join(', ') || 'none'}`
      );
    }
  },
  reset(): void {
    queue.length = 0;
    loopScript.calls.length = 0;
    loopScript.toolCalls.length = 0;
  },
};

function modelIdOf(model: unknown): string {
  if (typeof model === 'string') return model;
  const record = model as { modelId?: unknown; id?: unknown } | null;
  if (record && typeof record.modelId === 'string') return record.modelId;
  if (record && typeof record.id === 'string') return record.id;
  return 'unknown';
}

function partsOf(response: ScriptedResponse): ScriptedPart[] {
  if (response.parts) return response.parts;
  return response.text != null ? [{ type: 'text-delta', text: response.text }] : [];
}

/**
 * Drop-in for `ai`'s `streamText`, as far as `loopEngine` uses it.
 *
 * Tools are executed here rather than by a replayed step loop. `toolCallId` is
 * deterministic (`t<call>-<index>`) because it becomes the SSE `stepId`, and a
 * random one would put a fresh value into every rendered decision map.
 */
function systemText(system: string | SystemModelMessage[] | undefined): string {
  if (system == null) return '';
  return typeof system === 'string' ? system : system.map((m) => m.content).join('\n\n');
}

export function fakeLoopStreamText(options: {
  model: LanguageModel;
  system?: string | SystemModelMessage[];
  messages?: ModelMessage[];
  tools?: ToolSet;
  prepareStep?: (arg: { stepNumber: number }) =>
    | {
        toolChoice?: unknown;
        activeTools?: readonly string[];
        system?: string | SystemModelMessage[];
      }
    | undefined;
}): { stream: AsyncIterable<ScriptedPart> } {
  const callIndex = loopScript.calls.length;
  const tools = options.tools ?? {};
  const firstStep = options.prepareStep?.({ stepNumber: 0 });
  loopScript.calls.push({
    modelId: modelIdOf(options.model),
    // Was der erste Schritt WIRKLICH sieht: `prepareStep` legt die Rezept-
    // Registry (Methoden, `rezept_laden`, Agent-Default) auf den Basistext.
    // Der Loop schickt Prompt und Turn-Teil als zwei System-Nachrichten
    // (`withTurnContext`); aufgezeichnet wird, was das Modell zusammen liest.
    system: systemText(firstStep?.system ?? options.system),
    messagesJson: JSON.stringify(options.messages ?? []),
    toolNames: Object.keys(tools),
    toolChoice: firstStep?.toolChoice ?? null,
    messages: options.messages ?? [],
    firstStepActiveTools: firstStep?.activeTools ?? null,
    afterCallsToolChoice: null,
  });

  const response = queue.shift();
  if (!response) {
    throw new Error(
      `unscripted streamText call #${callIndex} (model=${modelIdOf(options.model)}); ` +
        `script one response per expected call`
    );
  }

  // Validation is async, so it runs as its own phase: a parallel step starts
  // all its executes in one tick afterwards, as `checkSearchConcurrency` expects.
  const prepareCall = async (call: ScriptedCall, i: number): Promise<() => Promise<void>> => {
    const entry = (tools as Record<string, { execute?: unknown }>)[call.tool];
    if (!entry || typeof entry.execute !== 'function') {
      throw new Error(
        `scripted tool "${call.tool}" is not mounted on this turn; mounted: ` +
          `${Object.keys(tools).join(', ') || 'none'}`
      );
    }
    // Validate + apply defaults exactly as the SDK does before invoking a tool.
    // Skipping this is not a shortcut, it silently changes behaviour:
    // `gruenerator_search` defaults `collection` through its schema, and a raw
    // call left it undefined, so the tool returned "Sammlung nicht verfügbar"
    // before reaching any search. Every guard downstream then saw a failure the
    // product would never have produced — a green map of an invented world,
    // which is the one thing this tier must not produce.
    // Go through `asSchema` rather than assuming zod: the loop hands the SDK
    // `jsonSchema(...)` wrappers (`toolsForProvider`), which carry `validate`
    // but no `.parse`. A schema without `validate` throws instead of falling
    // back to raw args — raw args are the failure mode described above.
    // Imported lazily: the test's `vi.mock('ai')` factory loads this module,
    // so a static value import of `ai` here deadlocks collection.
    const { asSchema } = await import('ai');
    const { validate } = asSchema((entry as { inputSchema?: FlexibleSchema<unknown> }).inputSchema);
    if (!validate) throw new Error(`scripted tool "${call.tool}" has no validating input schema`);
    const parsed = await validate(call.args);
    if (!parsed.success) throw parsed.error;
    const input = parsed.value;

    const execute = entry.execute as (
      input: unknown,
      opts: { toolCallId: string; messages: never[] }
    ) => unknown;
    return async () => {
      const result = await execute(input, { toolCallId: `t${callIndex}-${i}`, messages: [] });
      loopScript.toolCalls.push({ tool: call.tool, result });
    };
  };

  return {
    stream: (async function* () {
      const calls = response.calls ?? [];
      if (response.parallel) {
        const runs = await Promise.all(calls.map((call, i) => prepareCall(call, i)));
        await Promise.all(runs.map((run) => run()));
      } else {
        for (const [i, call] of calls.entries()) await (await prepareCall(call, i))();
      }
      const record = loopScript.calls[callIndex];
      if (record && calls.length > 0) {
        record.afterCallsToolChoice = options.prepareStep?.({ stepNumber: 1 })?.toolChoice ?? null;
      }
      yield* partsOf(response);
    })(),
  };
}

/** `generateText` is only reached by paths this lane does not script. */
export function fakeLoopGenerateText(): Promise<{ text: string }> {
  return Promise.resolve({ text: '' });
}
