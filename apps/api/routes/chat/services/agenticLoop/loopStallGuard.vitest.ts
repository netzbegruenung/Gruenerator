import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { MockLanguageModelV4 } from 'ai/test';

import { createClientToolGate } from './clientToolGate.js';
import { createToolLoopGuards } from './loopGuards.js';
import { runAgenticLoop, type LoopDeps, type LoopEngineParams } from './loopEngine.js';
import { createToolActivity } from './toolActivity.js';
import { wrapToolsForLoop } from './wrapTools.js';

import type { SSEWriter } from '../sseHelpers.js';

/**
 * The silent-stall class. A lane accepts the request, returns a stream, and then
 * emits nothing. Before this guard the agentic loop had no first-token deadline
 * at all — the turn sat there for the full 120s wall clock with no text, no
 * error and no heartbeat, which users reported as "it just aborts". The
 * single-pass path had had this protection for a while; the loop, which the
 * tier-3.5 demotion routes most turns through, had none.
 */

const repairModel = { id: 'repair' } as unknown as LoopEngineParams['model'];
const model = { id: 'synth' } as unknown as LoopEngineParams['model'];
const fallbackModel = { id: 'fallback' } as unknown as LoopEngineParams['model'];
const repairTools = { web_search: {} } as unknown as LoopEngineParams['tools'];

type Part = { type: string; text?: string };

function streamOf(parts: Part[]): ReturnType<LoopDeps['streamText']> {
  return {
    stream: (async function* () {
      yield* parts;
    })(),
  } as unknown as ReturnType<LoopDeps['streamText']>;
}

/** Opens fine, then never emits anything — the observed failure. */
function stallingStream(): ReturnType<LoopDeps['streamText']> {
  return {
    stream: (async function* () {
      await new Promise(() => {});
      yield { type: 'text-delta', text: 'unreachable' };
    })(),
  } as unknown as ReturnType<LoopDeps['streamText']>;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Silent for `gapMs`, one reasoning delta, silent again, then the answer. */
function thinkingStream(gapMs: number): ReturnType<LoopDeps['streamText']> {
  return {
    stream: (async function* () {
      await sleep(gapMs);
      yield { type: 'reasoning-delta', text: 'denke nach' };
      await sleep(gapMs);
      yield { type: 'text-delta', text: 'SPAETE_ANTWORT' };
    })(),
  } as unknown as ReturnType<LoopDeps['streamText']>;
}

/** Routes by model tag: the unified pass (`synth`) ends empty unless mapped, so the
 *  repair writer (`repair`) and its sibling (`fallback`) take over per the map. */
function depsFor(byModel: Record<string, () => ReturnType<LoopDeps['streamText']>>): {
  deps: LoopDeps;
  seen: string[];
} {
  const seen: string[] = [];
  const deps: LoopDeps = {
    streamText: ((o: { model: { id: string } }) => {
      seen.push(o.model.id);
      const make = byModel[o.model.id];
      return make ? make() : streamOf([]);
    }) as unknown as LoopDeps['streamText'],
    generateText: (() => Promise.resolve({})) as unknown as LoopDeps['generateText'],
  };
  return { deps, seen };
}

function params(over: Partial<LoopEngineParams>): LoopEngineParams {
  return {
    model,
    repairModel,
    tools: repairTools,
    toolSystem: 'TOOLSYS',
    buildRepairSystem: (s) => `SYNTHSYS::${s}`,
    getSourcesBlock: () => '[1] Quelle — Inhalt',
    messages: [],
    maxSteps: 6,
    temperature: 0.3,
    abortSignal: new AbortController().signal,
    forceFinish: () => false,
    onText: vi.fn(),
    onReasoning: vi.fn(),
    ...over,
  };
}

/** The writer's sibling fallback, reached through the unified-repair path. */
describe('synth stall guard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('falls back to the sibling lane when the synth goes silent', async () => {
    const { deps, seen } = depsFor({
      repair: stallingStream,
      fallback: () => streamOf([{ type: 'text-delta', text: 'ANTWORT_VON_FALLBACK' }]),
    });
    const onText = vi.fn();
    const onRepairWriterUnhealthy = vi.fn();

    const running = runAgenticLoop(
      params({ repairFallback: fallbackModel, onText, onRepairWriterUnhealthy }),
      deps
    );
    await vi.advanceTimersByTimeAsync(20_000);
    const out = await running;

    expect(out.text).toBe('ANTWORT_VON_FALLBACK');
    expect(onRepairWriterUnhealthy).toHaveBeenCalledExactlyOnceWith('synth_stall');
    expect(seen).toEqual(['synth', 'repair', 'fallback']);
  });

  it('hands the fallback its own history, built only when it fires (#4201)', async () => {
    const full = [{ role: 'user' as const, content: 'langer Verlauf' }];
    const pruned = [{ role: 'user' as const, content: 'gekürzt' }];
    const sent: Record<string, unknown> = {};
    const deps: LoopDeps = {
      streamText: ((o: { model: { id: string }; messages: unknown }) => {
        sent[o.model.id] = o.messages;
        if (o.model.id === 'repair') return stallingStream();
        if (o.model.id === 'synth') return streamOf([]);
        return streamOf([{ type: 'text-delta', text: 'OK' }]);
      }) as unknown as LoopDeps['streamText'],
      generateText: (() => Promise.resolve({})) as unknown as LoopDeps['generateText'],
    };
    const repairSiblingMessages = vi.fn((_system: string) => pruned);

    const running = runAgenticLoop(
      params({ repairMessages: full, repairFallback: fallbackModel, repairSiblingMessages }),
      deps
    );
    await vi.advanceTimersByTimeAsync(20_000);
    await running;

    expect(sent.repair).toBe(full);
    expect(sent.fallback).toBe(pruned);
    expect(repairSiblingMessages).toHaveBeenCalledExactlyOnceWith('SYNTHSYS::[1] Quelle — Inhalt');
  });

  it('emits nothing from the stalled pass — the user sees one clean answer', async () => {
    const { deps } = depsFor({
      repair: stallingStream,
      fallback: () => streamOf([{ type: 'text-delta', text: 'SAUBER' }]),
    });
    const onText = vi.fn();

    const running = runAgenticLoop(params({ repairFallback: fallbackModel, onText }), deps);
    await vi.advanceTimersByTimeAsync(20_000);
    const out = await running;

    expect(out.text).toBe('SAUBER');
    expect(onText).not.toHaveBeenCalled();
  });

  it('keeps the original answer when the writer stalls and no sibling is configured', async () => {
    const { deps, seen } = depsFor({ repair: stallingStream });

    const running = runAgenticLoop(params({}), deps);
    await vi.advanceTimersByTimeAsync(20_000);
    const out = await running;

    // The repair swallows the stall and keeps the (empty) original for the caller.
    expect(out.text).toBe('');
    expect(out.replacement).toBeUndefined();
    expect(seen).toEqual(['synth', 'repair']);
  });

  it('does NOT trip on a thinking model — reasoning counts as liveness', async () => {
    // 15s silent, reasoning, 15s silent, answer: 30s total, never 20s idle.
    const { deps, seen } = depsFor({ repair: () => thinkingStream(15_000) });
    const onReasoning = vi.fn();

    const running = runAgenticLoop(params({ repairFallback: fallbackModel, onReasoning }), deps);
    await vi.advanceTimersByTimeAsync(31_000);
    const out = await running;

    expect(out.text).toBe('SPAETE_ANTWORT');
    expect(onReasoning).toHaveBeenCalledWith('denke nach');
    expect(seen).not.toContain('fallback');
  });
});

/**
 * Der UNIFIED-Pfad hatte die Uhr nie bekommen. Der gather-Stream ist seit dem
 * 20.08.2026 bewacht, der synth seit Längerem — der eine Stream, der Werkzeuge
 * hält UND die Antwort schreibt, lief weiter nur gegen die absolute Decke
 * (`hardCapMs`, 300 s).
 *
 * Gemessen in #2948: je drei von vierzehn trivialen Zügen endeten auf
 * 300.0–300.5 s, jedes Mal bei anderen Items, zwei ohne einen einzigen
 * Werkzeugaufruf — und alle mit inhaltlich richtiger Antwort, weil der Text im
 * unified-Modus längst auf der Leitung war, bevor der Stream hängen blieb.
 */
describe('tool phase stall guard (unified)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const unified = (over: Partial<LoopEngineParams> = {}): LoopEngineParams => {
    const { repairModel: _repair, ...rest } = params(over);
    return rest;
  };

  /** Ohne `toolActivity` gilt der Deckel aus den gemounteten Werkzeugen: ohne
   *  Werkzeuge sind das 20 s Aufruf-Timeout + 15 s Vorlauf = 35 s. */
  const CEILING_MS = 35_000;

  it('gibt eine FERTIGE Antwort zurück, wenn nur der Stream nicht zugeht', async () => {
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            yield { type: 'text-delta', text: 'Paragraf 263 StGB' };
            yield { type: 'finish', finishReason: 'stop' };
            await new Promise(() => {});
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });
    const onText = vi.fn();

    const running = runAgenticLoop(unified({ onText }), deps);
    await vi.advanceTimersByTimeAsync(CEILING_MS + 1_000);
    const out = await running;

    // Kein Wurf: `finish` sagt, die Generierung war fertig. Sonst hängt der
    // Aufrufer die Abbruch-Fussnote an eine vollständige Antwort.
    expect(out.text).toBe('Paragraf 263 StGB');
    expect(onText.mock.calls.flat().join('')).toBe('Paragraf 263 StGB');
  });

  it('meldet einen Abbruch, wenn die Stille MITTEN in der Antwort steht', async () => {
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            yield { type: 'text-delta', text: 'Halber Satz' };
            await new Promise(() => {});
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });

    const running = runAgenticLoop(unified({}), deps).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(CEILING_MS + 1_000);
    const err = await running;

    // Ohne `finish` ist der Text ein Stumpf — als TimeoutError melden, damit
    // die Abbruch-Fussnote des Aufrufers greift.
    expect((err as Error).name).toBe('TimeoutError');
  });

  it('meldet NICHT an das Gesundheitsregister, wenn schon Text kam', async () => {
    // Ein Stillstand NACH sichtbarer Ausgabe kann einer vollständigen Antwort
    // folgen (Test oben) — ein Zäh-Vermerk gegen eine Lane, die gerade sauber
    // geantwortet hat, wäre schlicht falsch. Gemeldet wird unified nur eine
    // Lane, die keine Spur hinterliess.
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            yield { type: 'text-delta', text: 'Halber Satz' };
            await new Promise(() => {});
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });
    const onLaneUnhealthy = vi.fn();

    const running = runAgenticLoop(unified({ onLaneUnhealthy }), deps).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(CEILING_MS + 1_000);
    await running;

    expect(onLaneUnhealthy).not.toHaveBeenCalled();
  });

  it('wertet einen LAUFENDEN Werkzeugaufruf als Lebenszeichen', async () => {
    // Ein Erzeugungswerkzeug darf 90 s blockieren (TOOL_TIMEOUT_OVERRIDES_MS) —
    // weit über dem engen Fenster, das der Zähler erlaubt.
    let inFlight = 0;
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            yield { type: 'text-delta', text: 'Ich erstelle das PDF. ' };
            inFlight += 1;
            await sleep(90_000);
            inFlight -= 1;
            yield { type: 'text-delta', text: 'Fertig.' };
            yield { type: 'finish', finishReason: 'stop' };
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });

    const running = runAgenticLoop(unified({ toolActivity: { inFlight: () => inFlight } }), deps);
    await vi.advanceTimersByTimeAsync(91_000);
    const out = await running;

    expect(out.text).toBe('Ich erstelle das PDF. Fertig.');
  });

  it('lässt den Codegen für ein Browser-Werkzeug über das Fenster hinaus laufen (#7181)', async () => {
    // Umschlag, Gate und Zähler echt: die 77 s liegen in `clientToolGate.hold`,
    // also VOR der eigentlichen Ausführung des Werkzeugs.
    const toolActivity = createToolActivity();
    const gate = createClientToolGate(async () => {
      await sleep(77_000);
      return { clientToolName: 'run_python', clientArgs: { code: 'print(1)' } };
    });
    const tools = wrapToolsForLoop(
      { tabelle_auswerten: { execute: vi.fn() } } as unknown as LoopEngineParams['tools'],
      {
        sse: { send: vi.fn() } as unknown as SSEWriter,
        guards: createToolLoopGuards(),
        recordStep: vi.fn(),
        perCallTimeoutMs: 20_000,
        toolActivity,
        clientToolGate: gate,
      }
    );
    const execute = (
      tools.tabelle_auswerten as unknown as {
        execute: (i: unknown, o: { toolCallId: string }) => Promise<unknown>;
      }
    ).execute;
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            yield { type: 'text-delta', text: 'Ich rechne. ' };
            await execute({ auftrag: 'Summe' }, { toolCallId: 'c1' });
            yield { type: 'finish', finishReason: 'stop' };
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });

    const running = runAgenticLoop(unified({ tools, toolActivity }), deps);
    // Ein Abriss ist hier ein Ergebnis, keine unbehandelte Ablehnung.
    const settled = running.then(
      (out) => out.text,
      (err: unknown) => err
    );
    await vi.advanceTimersByTimeAsync(78_000);

    expect(await settled).toBe('Ich rechne. ');
    expect(gate.pending()?.clientToolName).toBe('run_python');
    expect(toolActivity.inFlight()).toBe(0);
  });

  /** Text, dann `gapMs` Stille ohne laufenden Aufruf (Mistral schreibt ein
   *  Werkzeugargument), dann der Rest. */
  const silentArgumentStream = (gapMs: number) => () =>
    ({
      stream: (async function* () {
        yield { type: 'text-delta', text: 'Entwurf. ' };
        await sleep(gapMs);
        yield { type: 'text-delta', text: 'Fertig.' };
        yield { type: 'finish', finishReason: 'stop' };
      })(),
    }) as unknown as ReturnType<LoopDeps['streamText']>;

  it('lässt Mistral ein stumm geschriebenes Werkzeugargument zu Ende schreiben', async () => {
    const mistral = {
      id: 'synth',
      provider: 'mistral.chat',
    } as unknown as LoopEngineParams['model'];
    const { deps } = depsFor({ synth: silentArgumentStream(60_000) });

    const running = runAgenticLoop(
      unified({ model: mistral, toolActivity: { inFlight: () => 0 } }),
      deps
    );
    await vi.advanceTimersByTimeAsync(61_000);
    const out = await running;

    expect(out.text).toBe('Entwurf. Fertig.');
  });

  it('lässt Panda ein stumm geschriebenes Werkzeugargument zu Ende schreiben', async () => {
    const panda = {
      id: 'synth',
      provider: 'melious.chat',
      modelId: 'deepseek-v4.1-flash',
    } as unknown as LoopEngineParams['model'];
    const { deps } = depsFor({ synth: silentArgumentStream(60_000) });

    const running = runAgenticLoop(
      unified({ model: panda, toolActivity: { inFlight: () => 0 } }),
      deps
    );
    await vi.advanceTimersByTimeAsync(61_000);
    const out = await running;

    expect(out.text).toBe('Entwurf. Fertig.');
  });

  it('reisst andere Anbieter weiter nach 45 s Stille ab', async () => {
    const melious = {
      id: 'synth',
      provider: 'melious.chat',
    } as unknown as LoopEngineParams['model'];
    const { deps } = depsFor({ synth: silentArgumentStream(60_000) });

    const running = runAgenticLoop(
      unified({ model: melious, toolActivity: { inFlight: () => 0 } }),
      deps
    ).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(61_000);
    const err = await running;

    expect((err as Error).name).toBe('TimeoutError');
  });

  /** Kein Wort vor dem Aufruf: das SDK liefert bis zum fertigen Argument
   *  keinen einzigen Teil (gemessen 19.11.2026). */
  const silentFromTheStart = (gapMs: number) => () =>
    ({
      stream: (async function* () {
        await sleep(gapMs);
        yield { type: 'text-delta', text: 'Fertig.' };
        yield { type: 'finish', finishReason: 'stop' };
      })(),
    }) as unknown as ReturnType<LoopDeps['streamText']>;

  it('Panda bekommt keine 8-s-Erstantwort-Frist, auch mit Ausweich dahinter', async () => {
    const panda = {
      id: 'synth',
      provider: 'melious.chat',
      modelId: 'deepseek-v4.1-flash',
    } as unknown as LoopEngineParams['model'];
    const { deps, seen } = depsFor({
      synth: silentFromTheStart(30_000),
      fallback: () => streamOf([{ type: 'text-delta', text: 'ZU_FRUEH' }]),
    });
    const onLaneUnhealthy = vi.fn();

    const running = runAgenticLoop(
      unified({
        model: panda,
        fallbackModels: [fallbackModel],
        toolActivity: { inFlight: () => 0 },
        onLaneUnhealthy,
      }),
      deps
    );
    await vi.advanceTimersByTimeAsync(31_000);
    const out = await running;

    expect(out.text).toBe('Fertig.');
    expect(seen).toEqual(['synth']);
    expect(onLaneUnhealthy).not.toHaveBeenCalled();
  });

  it('andere Lanes mit Ausweich wechseln weiter nach 8 s ohne Antwort', async () => {
    const { deps, seen } = depsFor({
      synth: silentFromTheStart(30_000),
      fallback: () => streamOf([{ type: 'text-delta', text: 'VOM_AUSWEICH' }]),
    });

    const running = runAgenticLoop(
      unified({ fallbackModels: [fallbackModel], toolActivity: { inFlight: () => 0 } }),
      deps
    );
    await vi.advanceTimersByTimeAsync(31_000);
    const out = await running;

    expect(out.text).toBe('VOM_AUSWEICH');
    expect(seen).toEqual(['synth', 'fallback']);
  });
});

/**
 * The empty class. Live 03.11.2026 Mistral Large 4 closed a thinking stream
 * with no text and no finish reason (reproduced against the API: 1 of 13
 * calls, `finish_reason` null after 64 s and 1.246 chars of thinking). The
 * loop shipped „keine passende Antwort" without a log line — three times in
 * one thread — while the single-pass path hands the same case to the sibling.
 */
describe('synth empty guard', () => {
  /** Thinks, then closes without a word and without a finish part. */
  const emptyStream = () => streamOf([{ type: 'reasoning-delta', text: 'denke nach' }]);

  it('hands an empty pass to the sibling lane once', async () => {
    const { deps, seen } = depsFor({
      repair: emptyStream,
      fallback: () => streamOf([{ type: 'text-delta', text: 'ANTWORT_VON_FALLBACK' }]),
    });
    const onText = vi.fn();
    const onRepairWriterUnhealthy = vi.fn();

    const out = await runAgenticLoop(
      params({ repairFallback: fallbackModel, onText, onRepairWriterUnhealthy }),
      deps
    );

    expect(out.text).toBe('ANTWORT_VON_FALLBACK');
    // The repair is silent — the caller's completion replace carries the text.
    expect(onText).not.toHaveBeenCalled();
    expect(onRepairWriterUnhealthy).toHaveBeenCalledExactlyOnceWith('synth_empty');
    expect(seen).toEqual(['synth', 'repair', 'fallback']);
  });

  it('leaves an empty pass to the caller when no sibling is configured', async () => {
    const { deps, seen } = depsFor({ repair: emptyStream });

    const out = await runAgenticLoop(params({}), deps);

    expect(out.text).toBe('');
    expect(seen).toEqual(['synth', 'repair']);
  });

  it('does not touch a pass that wrote an answer', async () => {
    const { deps, seen } = depsFor({
      repair: () => streamOf([{ type: 'text-delta', text: 'ANTWORT' }]),
      fallback: () => streamOf([{ type: 'text-delta', text: 'NIE' }]),
    });
    const onRepairWriterUnhealthy = vi.fn();

    const out = await runAgenticLoop(
      params({ repairFallback: fallbackModel, onRepairWriterUnhealthy }),
      deps
    );

    expect(out.text).toBe('ANTWORT');
    expect(onRepairWriterUnhealthy).not.toHaveBeenCalled();
    expect(seen).toEqual(['synth', 'repair']);
  });
});

/**
 * The SDK reports an abort as a stream part and then closes the stream
 * normally (ai v7). The loop read that as a finished answer: a half text
 * without the truncation note (#5365), an empty one as „keine passende
 * Antwort" (#5422). It must reach the caller as an abort.
 */
describe('abort part', () => {
  const unified = (over: Partial<LoopEngineParams> = {}): LoopEngineParams => {
    const { repairModel: _repair, ...rest } = params(over);
    return rest;
  };

  it('throws an AbortError when the hard cap cuts a half answer', async () => {
    const { deps } = depsFor({
      synth: () =>
        streamOf([
          { type: 'text-delta', text: 'Frage 3: Wir wollen die Konzentration' },
          { type: 'abort' },
        ]),
    });
    const onText = vi.fn();

    const err = await runAgenticLoop(unified({ onText }), deps).catch((e: unknown) => e);

    expect((err as Error).name).toBe('AbortError');
    expect(onText.mock.calls.flat().join('')).toBe('Frage 3: Wir wollen die Konzentration');
  });

  it('throws an AbortError when nothing was written yet', async () => {
    const { deps } = depsFor({ synth: () => streamOf([{ type: 'abort' }]) });

    const err = await runAgenticLoop(unified(), deps).catch((e: unknown) => e);

    expect((err as Error).name).toBe('AbortError');
  });

  it('does not move to the next lane after an abort', async () => {
    const { deps, seen } = depsFor({
      synth: () => streamOf([{ type: 'abort' }]),
      fallback: () => streamOf([{ type: 'text-delta', text: 'ZU_SPAET' }]),
    });

    await runAgenticLoop(unified({ fallbackModels: [fallbackModel] }), deps).catch(() => null);

    expect(seen).toEqual(['synth']);
  });
});

/**
 * Reasoning counts as liveness, but not forever (#5422): Large 4 thought for
 * five minutes without a word and ran into the hard cap, and because the
 * reasoning counted as output the next lane was never tried.
 */
describe('reasoning run budget', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const unified = (over: Partial<LoopEngineParams> = {}): LoopEngineParams => {
    const { repairModel: _repair, ...rest } = params(over);
    return rest;
  };

  /** Without tools mounted the unified window is 35 s (see above). */
  const CEILING_MS = 35_000;

  /** Thinks one delta per second for `ms`, then answers (or never stops). */
  const thinkingFor = (ms: number) => () =>
    ({
      stream: (async function* () {
        for (let t = 0; t < ms; t += 1_000) {
          await sleep(1_000);
          yield { type: 'reasoning-delta', text: '… ' };
        }
        yield { type: 'text-delta', text: 'NACH_LANGEM_DENKEN' };
        yield { type: 'finish', finishReason: 'stop' };
      })(),
    }) as unknown as ReturnType<LoopDeps['streamText']>;

  it('hands an endlessly thinking lane to the next one', async () => {
    const { deps, seen } = depsFor({
      synth: thinkingFor(Number.POSITIVE_INFINITY),
      fallback: () => streamOf([{ type: 'text-delta', text: 'ANTWORT_VOM_AUSWEICH' }]),
    });
    const onLaneUnhealthy = vi.fn();

    const running = runAgenticLoop(
      unified({ fallbackModels: [fallbackModel], onLaneUnhealthy }),
      deps
    );
    await vi.advanceTimersByTimeAsync(120_000 + CEILING_MS + 2_000);
    const out = await running;

    expect(out.text).toBe('ANTWORT_VOM_AUSWEICH');
    expect(seen).toEqual(['synth', 'fallback']);
    expect(onLaneUnhealthy).toHaveBeenCalledWith(0, 'stall');
  });

  it('reports a timeout when the last lane only thinks', async () => {
    const { deps } = depsFor({ synth: thinkingFor(Number.POSITIVE_INFINITY) });

    const running = runAgenticLoop(unified(), deps).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(120_000 + CEILING_MS + 2_000);
    const err = await running;

    expect((err as Error).name).toBe('TimeoutError');
  });

  it('lets a long but finite thought finish within budget plus window', async () => {
    const { deps, seen } = depsFor({
      synth: thinkingFor(140_000),
      fallback: () => streamOf([{ type: 'text-delta', text: 'ZU_FRUEH' }]),
    });

    const running = runAgenticLoop(unified({ fallbackModels: [fallbackModel] }), deps);
    await vi.advanceTimersByTimeAsync(142_000);
    const out = await running;

    expect(out.text).toBe('NACH_LANGEM_DENKEN');
    expect(seen).toEqual(['synth']);
  });

  it('starts the budget over after a tool call', async () => {
    const { deps } = depsFor({
      synth: () =>
        ({
          stream: (async function* () {
            for (let t = 0; t < 100_000; t += 1_000) {
              await sleep(1_000);
              yield { type: 'reasoning-delta', text: '… ' };
            }
            yield { type: 'tool-call', toolName: 'web_search' };
            yield { type: 'tool-result', toolName: 'web_search' };
            for (let t = 0; t < 100_000; t += 1_000) {
              await sleep(1_000);
              yield { type: 'reasoning-delta', text: '… ' };
            }
            yield { type: 'text-delta', text: 'ZWEI_SCHRITTE' };
            yield { type: 'finish', finishReason: 'stop' };
          })(),
        }) as unknown as ReturnType<LoopDeps['streamText']>,
    });

    const running = runAgenticLoop(unified(), deps);
    await vi.advanceTimersByTimeAsync(202_000);
    const out = await running;

    expect(out.text).toBe('ZWEI_SCHRITTE');
  });
});

/**
 * Against the real `streamText`, so the tests above do not rest on a guess
 * about the SDK: an aborted turn arrives as an `abort` part on a stream that
 * then closes normally.
 */
describe('abort part — real SDK stream', () => {
  it('turns the hard cap into an AbortError and keeps the half text', async () => {
    const controller = new AbortController();
    const realModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: 'stream-start', warnings: [] });
            c.enqueue({ type: 'text-start', id: 't' });
            c.enqueue({ type: 'text-delta', id: 't', delta: 'Halber Satz' });
            // Then the provider hangs — no finish, no close.
          },
        }),
      }),
    });
    const onText = vi.fn((d: string) => {
      if (d.includes('Halber')) setTimeout(() => controller.abort(), 0);
    });
    const { repairModel: _repair, ...unified } = params({
      model: realModel,
      messages: [{ role: 'user', content: 'Frage' }],
      onText,
      abortSignal: controller.signal,
    });

    const err = await runAgenticLoop(unified).catch((e: unknown) => e);

    expect((err as Error).name).toBe('AbortError');
    expect(onText.mock.calls.flat().join('')).toBe('Halber Satz');
  });
});
