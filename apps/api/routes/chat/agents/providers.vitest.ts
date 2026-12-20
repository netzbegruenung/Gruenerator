import { describe, it, expect, vi } from 'vitest';
import { type LanguageModel } from 'ai';

import {
  AVAILABLE_MODELS,
  getContextWindow,
  getRepairWriterFallback,
  loopSynthChoice,
  getModelConfig,
  isUnifiedGemma,
  LEGACY_MODEL_ALIASES,
  resolveModelTuple,
  unifiedFallbackStages,
  loopLaneTargets,
  resolveLoopLaneChain,
} from './providers.js';
import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS,
  GEMMA_31B_PRIMARY,
} from '../../../services/ai/gemmaHosts.js';
import { _resetModelHealthForTests, recordSlowVerdict } from '../../../services/ai/modelHealth.js';
import {
  PANDA_FALLBACK_MODEL,
  PANDA_LANE_MODEL,
  isExcludedTextModel,
} from '../../../services/ai/textModelPolicy.js';

import {
  LOOP_SYNTH_FALLBACK,
  LOOP_SYNTH_PRIMARY,
  GEMMA_31B_ON_MELIOUS_SPEED,
  mayWriteAnswer,
  resolveAutoSelection,
} from './autoPolicy.js';

/**
 * Die Lanes, die eine Nutzer-Antwort schreiben dürfen.
 *
 * `verdigado-pro` stand hier bis 19.08.2026 und war ein Irrtum, den der Name
 * gedeckt hat: am LiteLLM-Proxy nachgemessen antwortet der Alias mit
 * `model: "gpt-oss:120b-ctx128k"` — also mit genau dem Modell, das
 * AVOID_AS_SYNTH ausschliesst. Die Ausweichkette bei zähem Primär zeigte
 * damit auf ein Verbots-Modell.
 */
const WRITER_MODELS = new Set([
  GEMMA_31B_ON_MELIOUS.model,
  GEMMA_31B_ON_CORTECS.model,
  'mistral-5-nano',
]);

describe('isUnifiedGemma (lanes with the Gemma ladder behind them)', () => {
  it.each([
    ['melious', 'gemma-4-31b', true],
    ['melious', 'gemma-4-31b:balanced', true],
    ['melious', 'gemma-4-31b:speed', true],
    ['melious', 'gemma-4-31b:eco', true],
    ['melious', 'gemma-4-26b-a4b', false],
    ['melious', 'gemma-4-26b-a4b:speed', false],
    ['cortecs', 'gemma-4-31b-it', false],
    ['cortecs', 'mistral-small-3.2', false],
    ['greenpt', 'gemma4-31b', false],
    ['melious', 'gruenerator-panda', false],
    ['melious', 'deepseek-v4.1-flash', false],
  ])('%s/%s -> unified %s', (provider, model, expected) => {
    expect(isUnifiedGemma(provider, model)).toBe(expected);
  });

  it('treats the Melious Gemma of the Balanced route as unified', () => {
    expect(isUnifiedGemma('melious', GEMMA_31B_ON_MELIOUS.model)).toBe(true);
  });
});

describe('the real default lane resolves to a unified loop', () => {
  it.each(['agentic', 'search'])(
    'auto + intent %s -> melious gemma 31b -> unified',
    async (intent) => {
      const selection = resolveAutoSelection({ intent });
      const tuple = await resolveModelTuple(selection.modelId, 'req-default-lane');
      expect(tuple).toMatchObject({ provider: 'melious' });
      expect(isUnifiedGemma(tuple!.provider, tuple!.model)).toBe(true);
    }
  );
});

describe('repair writer policy (loopSynthChoice)', () => {
  it('auto selection writes with the best writer, NEVER a think model', () => {
    const choice = loopSynthChoice('verdigado-think', true);
    expect(choice.provider).not.toBeNull();
    expect(WRITER_MODELS.has(choice.model)).toBe(true);
    expect(choice.model).not.toBe('verdigado-think');
  });

  it('a think-lane selection is ALSO rewritten to a fast writer (latency fix)', () => {
    // The user picking the gemma-4 lane resolves to verdigado-think as primary;
    // synthesis must not run on the reasoning model even though it isn't "auto".
    const choice = loopSynthChoice('verdigado-think', false);
    expect(choice.provider).not.toBeNull();
    expect(choice.model).not.toBe('verdigado-think');
    expect(WRITER_MODELS.has(choice.model)).toBe(true);
  });

  it('an explicit fast model selection is honored verbatim (no swap)', () => {
    // gemma4-31b statt verdigado-pro: die Aussage des Tests ist „eine bewusste
    // Wahl wird nicht umgeschrieben", und dafür braucht es eine Lane, die
    // schreiben DARF. verdigado-pro ist seit der Proxy-Messung vom 19.08.2026
    // keine mehr — siehe WRITER_MODELS.
    const choice = loopSynthChoice('gemma4-31b', false);
    expect(choice.provider).toBeNull();
    expect(choice.model).toBe('gemma4-31b');
  });

  it('verdigado-pro schreibt nie die Antwort — der Alias ist gpt-oss', () => {
    // Am Proxy gemessen (19.08.2026): der Alias antwortet mit
    // `model: "gpt-oss:120b-ctx128k"`, und die Probe zeigt den Ausfallgrund
    // gleich mit — `content: ""` bei gefuelltem `reasoning`. Im Abnahmelauf
    // landete Planer-Text als Nutzer-Antwort („We will call gruenerator_search
    // …"). Der Name verraet das Modell nicht, deshalb dieser Test.
    for (const undecided of [true, false]) {
      const choice = loopSynthChoice('verdigado-pro', undecided);
      expect(choice.model).not.toBe('verdigado-pro');
      expect(WRITER_MODELS.has(choice.model)).toBe(true);
    }
    expect(mayWriteAnswer({ model: 'verdigado-pro' })).toBe(false);
  });

  it('der erklaerte Synth-Ausweich ist selbst policy-konform', () => {
    // Er war es nicht: LOOP_SYNTH_FALLBACK zeigte auf litellm/verdigado-pro.
    expect(mayWriteAnswer({ model: LOOP_SYNTH_FALLBACK.model })).toBe(true);
    expect(mayWriteAnswer({ model: LOOP_SYNTH_PRIMARY.model })).toBe(true);
  });

  it('never routes a Chinese model into the synth slot', () => {
    for (const isAuto of [true, false]) {
      expect(loopSynthChoice('qwen3.5-122b', isAuto).model).not.toMatch(/qwen/);
    }
  });
});

describe('AVAILABLE_MODELS', () => {
  it('all entries have contextWindow field', () => {
    for (const [id, config] of Object.entries(AVAILABLE_MODELS)) {
      expect(config.contextWindow, `${id} missing contextWindow`).toBeGreaterThan(0);
    }
  });

  /**
   * Die China-Sperre gilt für jede Lane, die ein Mensch wählen oder die ein
   * Ausweich treffen kann — außer der einen benannten Ausnahme. Ohne diesen
   * Test prüfte nichts `AVAILABLE_MODELS` gegen die Sperre; die Lane „Panda"
   * hätte sich unbemerkt vervielfältigen können.
   */
  it('lässt ein gesperrtes Modell nur auf der Lane „Panda" zu', () => {
    const banned = Object.entries(AVAILABLE_MODELS)
      .filter(([, config]) => isExcludedTextModel(config.model))
      .map(([id]) => id);
    expect(banned).toEqual(['gruenerator-panda']);
    expect(AVAILABLE_MODELS['gruenerator-panda']?.model).toBe(PANDA_LANE_MODEL);
  });

  it('„Panda" fällt auf Ultra zurück, nicht auf eine andere Lane', async () => {
    const tuple = await resolveModelTuple('gruenerator-panda', 'test');
    expect(tuple).toMatchObject({ provider: 'melious', model: 'deepseek-v4.1-flash' });
    expect(tuple?.sibling).toEqual({
      provider: 'mistral',
      model: 'mistral-5-flash',
      contextWindow: 1_048_576,
    });
  });

  it('Speed ist Mistral 5 Nano, Ultra Mistral 5 Flash (18.12.2026)', () => {
    expect(getModelConfig('gruenerator-speed')).toMatchObject({
      provider: 'mistral',
      model: 'mistral-5-nano',
    });
    expect(getModelConfig('gruenerator-ultra')).toMatchObject({
      provider: 'mistral',
      model: 'mistral-5-flash',
    });
  });

  it('Ultra und Panda tragen ihr gemessenes Fenster, nicht CTX_FULL (22.10.2026)', () => {
    expect(getContextWindow('gruenerator-ultra')).toBe(1_048_576);
    // Unter Melious' 1M: der grösste gemessene Zug, mit Abstand zum 60-s-Gateway.
    expect(getContextWindow('gruenerator-panda')).toBe(880_000);
    // Der Ausweich trägt mindestens so viel wie die Lane, die er auffängt.
    expect(getContextWindow('gruenerator-ultra')).toBeGreaterThanOrEqual(
      getContextWindow('gruenerator-panda')
    );
  });
});

describe('getContextWindow', () => {
  // Measured, not copied from datasheets. Mistral reports its own limit on
  // overflow (`262144 maximum context length`); the Ollama-backed Verdigado
  // lanes silently truncate instead of erroring, so they stay below the
  // measured fallback rather than at the nominal window.
  //
  // Re-measured 2026-07-31 (needle at prompt start): ~130k sent came back with
  // prompt_tokens 122,956 and the needle intact, ~155k collapsed to 65,539
  // with the needle gone. 120k sits under the highest verified value; the
  // tag's 128k would sit in the unmeasured stretch right before the cliff.
  it('returns correct context window for known models', () => {
    expect(getContextWindow('mistral-large')).toBe(262_144);
    // 131.000: was Cortecs' `GET /v1/models` am 29.08.2026 für
    // `mistral-small-3.2-24b-instruct-2506` meldet. Die 120k davor waren
    // Ollamas gemessene Kürzungsschwelle auf Verdigado — dorthin routet diese
    // Lane nicht mehr (services/ai/litellmRetired.ts).
    expect(getContextWindow('gpt-oss')).toBe(128_000);
    // Gemma 4 trägt die 128k des Cortecs-Endpunkts: infercom lehnt über
    // 131.072 laut ab, per Nadelprobe bestätigt (#3067, gemmaHosts.ts).
    expect(getContextWindow('gemma-4')).toBe(128_000);
    // `gemma-regolo` (F0-Alias) löst seit dem Melious-Umzug auf Melious auf. Dessen
    // Standardweg nimmt nur ~45k; grössere Züge gehen auf `:speed` (131k,
    // Nadelprobe 23.09.2026), daher dieselben 128k wie Cortecs.
    expect(getContextWindow('gemma-regolo')).toBe(128_000);
    expect(getContextWindow('melious')).toBe(128_000);
    // F0-Alias `regolo` → Gemma-Antwortlane (Cortecs, 128k).
    expect(getContextWindow('regolo')).toBe(128_000);
  });

  it('returns default for unknown model', () => {
    expect(getContextWindow('nonexistent-model')).toBe(32768);
  });

  it('returns default for null/undefined model', () => {
    expect(getContextWindow(null)).toBe(32768);
    expect(getContextWindow(undefined)).toBe(32768);
  });

  it('uses provider fallback when model is unknown', () => {
    expect(getContextWindow('auto', 'mistral')).toBe(262_144);
    // `litellm` wird nur noch als Name gelesen und bedient Cortecs.
    expect(getContextWindow('auto', 'litellm')).toBe(128_000);
  });

  it('legacy litellm ID resolves to the small answer lane window', () => {
    expect(getContextWindow('litellm', 'mistral')).toBe(128_000);
  });

  // The unknown-model fallback stays conservative on purpose: an unrecognised
  // model may be small, and over-declaring costs silent truncation upstream.
  it('keeps the unknown-model fallback conservative', () => {
    expect(getContextWindow('nonexistent-model')).toBe(32768);
  });
});

describe('getModelConfig', () => {
  it('returns single config for pinned models', () => {
    const config = getModelConfig('mistral-large');
    expect(config).not.toBeNull();
    expect(config!.kind).toBe('single');
    if (config?.kind === 'single') {
      expect(config.provider).toBe('mistral');
      expect(config.contextWindow).toBe(262_144);
    }
  });

  /**
   * Die Lane hiess einmal nach ihrem Modell und tut es nicht mehr: gpt-oss ist
   * hier weg, weil `AVOID_AS_SYNTH` es vom Antwortschreiben ausschliesst und
   * seine Denk-Tokens gegen `max_tokens` zählen (#3064). Der NAME bleibt, er
   * steckt in persistierten Thread-Zuständen (F0).
   */
  it('serves the gpt-oss lane id from the small answer lane', () => {
    const config = getModelConfig('gpt-oss');
    expect(config).not.toBeNull();
    expect(config!.kind).toBe('single');
    expect(config!.provider).toBe('melious');
    expect(config!.model).toBe('gemma-4-31b:eco');
    expect(config!.contextWindow).toBe(128_000);
  });

  it('aliases legacy IDs to the small answer lane', () => {
    expect(getModelConfig('litellm')).toBe(getModelConfig('gpt-oss'));
    expect(getModelConfig('gpt-oss-regolo')).toBe(getModelConfig('gpt-oss'));
    expect(getModelConfig('gemma-litellm')).toBe(getModelConfig('gemma-4'));
    // `gemma-regolo` ist seit dem 14.09.2026 NICHT mehr dasselbe Objekt wie
    // `gemma-4`: die Antwortlane liegt auf Cortecs, und dieser Alias ist die
    // historisch Regolo benennende Kennung (F0, persistiert) — er bedient seit
    // dem Melious-Umzug Melious. Zwei Kennungen, die verschiedene Hosts MEINEN, dürfen nicht auf
    // dieselbe Konfiguration zeigen, sonst zeigt der Ausweg auf sich selbst.
    // Was der Alias garantieren muss, ist nur: er löst auf, und er meint den
    // Gemma-Ausweichhost.
    expect(getModelConfig('gemma-regolo')).not.toBeNull();
    expect(getModelConfig('gemma-regolo')).toMatchObject({
      provider: GEMMA_31B_ON_MELIOUS.provider,
      model: GEMMA_31B_ON_MELIOUS.model,
    });
    expect(getModelConfig('gemma-melious')).toBe(getModelConfig('gemma-regolo'));
    // F0: die Nutzer-Kennung `regolo` löst auf die Gemma-Antwortlane auf.
    expect(getModelConfig('regolo')).toBe(getModelConfig('gemma-4'));
  });

  it('returns null for unknown model', () => {
    expect(getModelConfig('nonexistent')).toBeNull();
  });

  it('every legacy alias points at a registered lane and shadows none', () => {
    for (const [alias, target] of Object.entries(LEGACY_MODEL_ALIASES)) {
      expect(AVAILABLE_MODELS[target], `${alias} → ${target}`).toBeDefined();
      expect(Object.hasOwn(AVAILABLE_MODELS, alias), alias).toBe(false);
      expect(LEGACY_MODEL_ALIASES[target], `${target} is itself an alias`).toBeUndefined();
    }
  });

  it('resolves no prototype key as a model', () => {
    expect(getModelConfig('constructor')).toBeNull();
    expect(getContextWindow('toString')).toBe(32768);
  });

  it('resolves the fallback sibling through the same lookup', async () => {
    const tuple = await resolveModelTuple('mistral-medium-3.5', 'r');
    expect(tuple?.sibling?.model).toBe(getModelConfig('gemma-4')?.model);
  });
});

describe('resolveModelTuple — size-aware overflow routing', () => {
  // Stufe 2: an overflow lane serves two very differently sized backends. The
  // reported contextWindow must follow the side actually chosen, otherwise the
  // request is pruned to the small lane's budget while running on the big one.
  // Gemma 4 left the overflow scheme on 2026-07-31: Verdigado's Gemma answers
  // in 38s against the other host's 4s and thinks unstoppably (no flag disables it on
  // that host), so there is no load-balancing decision left to make. Seit 19.08.2026 bedient Verdigado diese Lane auch als
  // Ausweg nicht mehr; diese Fälle halten fest, dass kein Zug dort landet.
  it('resolves Gemma 4 to the zentral gewählten Host, never to Verdigado', async () => {
    const tuple = await resolveModelTuple('gemma-4', 'req-primary');
    expect(tuple).not.toBeNull();
    // Gegen `GEMMA_31B_PRIMARY` und nicht gegen einen abgetippten Namen: WER
    // Gemma bedient, ist seit dem 25.08.2026 eine Zeile in
    // services/ai/gemmaHosts.ts. Ein Test, der den Host hier wiederholt, macht
    // aus einem Einzeiler-Wechsel wieder eine Suche — und das ist genau das,
    // was die Zentralisierung beseitigt hat.
    expect(tuple!.provider).toBe(GEMMA_31B_PRIMARY.provider);
    expect(tuple!.model).toBe(GEMMA_31B_PRIMARY.model);
    // Was NICHT vom Host abhängt und deshalb hart steht: Verdigado bedient
    // diese Lane nie, weder als Primär noch als Ausweg.
    expect(tuple!.provider).not.toBe('litellm');
    expect(tuple!.sibling?.provider).not.toBe('litellm');
    // Das Fenster folgt dem HOST, nicht den Gewichten: Cortecs' Endpunkt
    // führt 128k (Katalog), die Gewichte tragen mehr. Genau diese Asymmetrie war der
    // Fehler, den der Verdigado-Ausweich schon einmal hatte — der Prompt wurde
    // gegen das grössere Fenster bemessen und lief auf dem kleineren in eine
    // stille Kürzung.
    expect(tuple!.contextWindow).toBe(128_000);
  });

  it('weicht auf dieselben 31B-Gewichte bei einem anderen Anbieter aus', async () => {
    const tuple = await resolveModelTuple('gemma-4', 'req-fallback');
    // Bis 19.08.2026 stand hier litellm/verdigado-think: 20s bis zum ersten
    // Token, Denken nicht abschaltbar, und EIN Inferenz-Slot, den sich der
    // Ausweg mit den GPT-OSS-Lanes teilte — also genau dann belegt, wenn er
    // gebraucht wird. Der Ausweg darf nicht an derselben Engstelle hängen wie
    // die Lane, die ihn braucht.
    //
    // Am 21.08.2026 stand hier für einen halben Tag greenpt/gemma4 und ist es
    // nicht mehr: es denkt unabschaltbar (4615 ms bis zum ersten Token) und
    // seine Parameterzahl ist unbelegt. Der Ausweg einer Lane, die dem Nutzer
    // Prosa schreibt, muss dieselben Gewichte fahren wie ihr Primär — sonst
    // sitzt das Qualitätsgefälle genau dort, wo niemand es misst. Das MODELL
    // ist deshalb identisch mit `gemma-4`, nur der ANBIETER ist ein anderer;
    // wäre auch der gleich, wäre es kein Ausweg.
    //
    // Am 25.08.2026 haben Primär und Ausweich die Plätze getauscht — Cortecs
    // schreibt, Melious weicht aus (Messreihe in services/ai/gemmaHosts.ts).
    // Die Aussage dieses Tests ist davon unberührt und wird deshalb aus den
    // Konstanten gebaut: gleiches MODELL, anderer ANBIETER.
    expect(tuple!.provider).toBe(GEMMA_31B_PRIMARY.provider);
    expect(tuple!.sibling).toEqual({
      provider: GEMMA_31B_ALTERNATE.provider,
      model: GEMMA_31B_ALTERNATE.model,
      contextWindow: GEMMA_31B_ALTERNATE.contextWindow,
    });
    expect(tuple!.sibling!.provider).not.toBe(tuple!.provider);
  });

  it('resolves a plain single lane', async () => {
    const tuple = await resolveModelTuple('mistral-medium-3.5', 'req-single');
    expect(tuple!.provider).toBe('mistral');
    expect(tuple!.contextWindow).toBe(262_144);
  });
});

/**
 * Beide `getModel`-Türen müssen das Ausweich-Veto durchreichen.
 *
 * Es gibt ZWEI: die in `services/ai/providers.ts` und diese hier in
 * `routes/chat/agents/providers.ts` — und die zweite ist die, die der ganze
 * Chat-Pfad benutzt (`responseStreamingService`, Synth-Slot,
 * `getRepairWriterFallback`). Beim ersten Anlauf am 19.08.2026 war nur die
 * erste gepatcht; das Veto reiste im Options-Objekt mit und wurde hier still
 * verworfen. Der Fix bewirkte nichts.
 *
 * Warum der bestehende Test das nicht sah: er prüfte das an `getModel`
 * ÜBERGEBENE Options-Objekt gegen eine Attrappe — also den Aufruf, nicht die
 * Wirkung. Dieser Test greift deshalb an `pickHealthyTarget`, der Stelle, an
 * der das Veto ankommen muss.
 */
describe('das Ausweich-Veto überlebt die zweite getModel-Tür', () => {
  it('reicht acceptTarget an pickHealthyTarget durch', async () => {
    const seen: unknown[] = [];
    vi.doMock('../../../services/ai/modelSiblings.js', () => ({
      pickHealthyTarget: (_p: string, _m: string, isAcceptable?: unknown) => {
        seen.push(isAcceptable);
        return null;
      },
    }));
    vi.resetModules();
    const fresh = await import('./providers.js');
    const veto = (t: { model: string }) => t.model !== 'verdigado-pro';

    fresh.getModel('mistral', 'mistral-medium-2604', { acceptTarget: veto });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(veto);
    vi.doUnmock('../../../services/ai/modelSiblings.js');
    vi.resetModules();
  });
});

describe('unifiedFallbackStages', () => {
  it('stellt hinter Melious :balanced erst :speed, dann Mistral 5 Nano', () => {
    expect(unifiedFallbackStages('melious', 'gemma-4-31b:balanced')).toEqual([
      GEMMA_31B_ON_MELIOUS_SPEED,
      LOOP_SYNTH_FALLBACK,
    ]);
  });

  it('behandelt den Namen ohne Variante wie :balanced', () => {
    expect(unifiedFallbackStages('melious', 'gemma-4-31b')).toEqual([
      GEMMA_31B_ON_MELIOUS_SPEED,
      LOOP_SYNTH_FALLBACK,
    ]);
  });

  it('läuft der Turn schon auf :speed, folgen :balanced und Mistral', () => {
    expect(unifiedFallbackStages('melious', 'gemma-4-31b:speed')).toEqual([
      { provider: GEMMA_31B_ON_MELIOUS.provider, model: GEMMA_31B_ON_MELIOUS.model },
      LOOP_SYNTH_FALLBACK,
    ]);
  });

  it('lässt :speed weg, wenn :balanced auf dem Draht ohnehin als :speed rausging', () => {
    expect(unifiedFallbackStages('melious', 'gemma-4-31b:balanced', 'gemma-4-31b:speed')).toEqual([
      LOOP_SYNTH_FALLBACK,
    ]);
  });

  it('gibt anderen Lanes keine Ausweichstufen', () => {
    expect(unifiedFallbackStages('mistral', 'mistral-5-nano')).toEqual([]);
    expect(unifiedFallbackStages('cortecs', 'gemma-4-31b-it')).toEqual([]);
  });
});

describe('resolveLoopLaneChain', () => {
  const ids = (chain: ReturnType<typeof resolveLoopLaneChain>) =>
    chain.map((s) => `${s.provider}/${s.model}`);

  it('gesund: die gewählte Stufe zuerst, dahinter :speed und Mistral 5 Nano', () => {
    _resetModelHealthForTests();
    expect(ids(resolveLoopLaneChain('melious', 'gemma-4-31b:balanced'))).toEqual([
      'melious/gemma-4-31b:balanced',
      'melious/gemma-4-31b:speed',
      `mistral/${LOOP_SYNTH_FALLBACK.model}`,
    ]);
  });

  it('ein zäher :balanced rückt ans Ende — der Zug startet auf :speed, nie auf Cortecs', () => {
    _resetModelHealthForTests();
    recordSlowVerdict('melious', 'gemma-4-31b:balanced', 'test');
    const chain = ids(resolveLoopLaneChain('melious', 'gemma-4-31b:balanced'));
    expect(chain).toEqual([
      'melious/gemma-4-31b:speed',
      `mistral/${LOOP_SYNTH_FALLBACK.model}`,
      'melious/gemma-4-31b:balanced',
    ]);
    expect(chain.some((id) => id.startsWith('cortecs/'))).toBe(false);
    _resetModelHealthForTests();
  });

  it('ging :balanced auf dem Draht als :speed raus, fehlt die :speed-Stufe', () => {
    _resetModelHealthForTests();
    expect(
      ids(resolveLoopLaneChain('melious', 'gemma-4-31b:balanced', 'gemma-4-31b:speed'))
    ).toEqual(['melious/gemma-4-31b:balanced', `mistral/${LOOP_SYNTH_FALLBACK.model}`]);
  });

  // Gilt für jede Lane ausser Melious-Gemma (Panda, GreenPT, Cortecs) — Mistral
  // steht hier, weil nur dessen Getter ohne Schlüssel baut.
  it('Mistral: die gewählte Stufe, dahinter Gemma :speed', () => {
    _resetModelHealthForTests();
    expect(ids(resolveLoopLaneChain('mistral', 'mistral-5-nano'))).toEqual([
      'mistral/mistral-5-nano',
      'melious/gemma-4-31b:speed',
    ]);
  });

  it('Panda: DeepSeek, dahinter sein eigener Ausweich GLM-5.3, dann Gemma :speed', () => {
    _resetModelHealthForTests();
    expect(ids(resolveLoopLaneChain('melious', PANDA_LANE_MODEL))).toEqual([
      `melious/${PANDA_LANE_MODEL}`,
      `melious/${PANDA_FALLBACK_MODEL}`,
      'melious/gemma-4-31b:speed',
    ]);
  });

  /**
   * Die China-Sperre in den Loop-Ketten: GLM-5.3 ist der Ausweich von Panda
   * und von niemandem sonst. Jede wählbare Lane wird durchgegangen, damit ein
   * neuer Zweig in `resolveLoopLaneChain` das Modell nicht still weiterreicht.
   */
  it('kein gesperrtes Modell in der Loop-Kette einer anderen Lane als Panda', () => {
    _resetModelHealthForTests();
    const leaks = Object.entries(AVAILABLE_MODELS)
      .filter(([id, config]) => id !== 'gruenerator-panda' && config.kind === 'single')
      .flatMap(([id, config]) =>
        loopLaneTargets(config.provider, config.model)
          .map((t) => `${t.provider}/${t.model}`)
          .filter((stage) => isExcludedTextModel(stage))
          .map((stage) => `${id} → ${stage}`)
      );
    expect(leaks).toEqual([]);
  });

  it('ein zäher Mistral bleibt vorn — die Wahl Ultra wechselt nur, wenn er schweigt', () => {
    _resetModelHealthForTests();
    recordSlowVerdict('mistral', 'mistral-5-nano', 'test');
    expect(ids(resolveLoopLaneChain('mistral', 'mistral-5-nano'))[0]).toBe(
      'mistral/mistral-5-nano'
    );
    _resetModelHealthForTests();
  });
});

describe("getRepairWriterFallback (sibling = next stage of the writer's lane chain)", () => {
  const sibling = (provider: string, name: string) =>
    getRepairWriterFallback({ provider, name, model: {} as LanguageModel });

  it.each([
    ['melious', 'gemma-4-31b:balanced', 'gemma-4-31b:speed'],
    ['mistral', 'mistral-5-nano', 'gemma-4-31b:speed'],
    ['melious', 'gemma-4-31b:speed', 'gemma-4-31b:balanced'],
  ])('%s/%s -> %s', (provider, name, expected) => {
    _resetModelHealthForTests();
    const s = sibling(provider, name);
    expect(s?.name).toBe(expected);
    expect(s?.contextWindow).toBe(GEMMA_31B_ON_MELIOUS.contextWindow);
  });

  it("Panda's writer falls back to GLM-5.3 with its measured window", () => {
    _resetModelHealthForTests();
    const s = sibling('melious', PANDA_LANE_MODEL);
    expect(s?.name).toBe(PANDA_FALLBACK_MODEL);
    expect(s?.contextWindow).toBe(513_000);
  });

  it('a slow :balanced writer still gets :speed, not itself', () => {
    _resetModelHealthForTests();
    recordSlowVerdict('melious', 'gemma-4-31b:balanced', 'test');
    expect(sibling('melious', 'gemma-4-31b:balanced')?.name).toBe('gemma-4-31b:speed');
    _resetModelHealthForTests();
  });

  it(':speed slow behind :balanced -> Mistral 5 Nano with its own window', () => {
    _resetModelHealthForTests();
    recordSlowVerdict('melious', 'gemma-4-31b:speed', 'test');
    const s = sibling('melious', 'gemma-4-31b:balanced');
    expect(s?.name).toBe(LOOP_SYNTH_FALLBACK.model);
    expect(s?.contextWindow).toBe(262_144);
    _resetModelHealthForTests();
  });
});
