import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── Mocks ──────────────────────────────────────────────────────────────────

const mockStreamText = vi.fn();
vi.mock('ai', () => ({
  streamText: (...args: unknown[]) => mockStreamText(...args),
  // `classifyProviderError` (providerErrors.js) asks the SDK first — without
  // this the upstream-error classification would crash on `undefined.isInstance`.
  APICallError: class APICallError extends Error {
    static isInstance(err: unknown): boolean {
      return err instanceof APICallError;
    }
    statusCode: number | undefined;
    isRetryable: boolean;
    constructor({ message, statusCode }: { message: string; statusCode?: number }) {
      super(message);
      this.name = 'APICallError';
      this.statusCode = statusCode;
      this.isRetryable = statusCode == null ? false : statusCode >= 500 || statusCode === 429;
    }
  },
}));

const mockResolveModelTuple = vi.fn();
const mockGetModel = vi.fn();
const mockIsVisionCapable = vi.fn((_model: string) => true);
vi.mock('../agents/providers.js', () => ({
  getModel: (provider: string, model: string, options?: unknown) => {
    mockGetModel(provider, model, options);
    return { provider, model };
  },
  resolveModelTuple: (...args: unknown[]) => mockResolveModelTuple(...args),
  VISION_MODEL: { provider: 'mistral', model: 'mistral-medium-2604' },
  isVisionCapable: (model: string) => mockIsVisionCapable(model),
}));

vi.mock('../../../services/ai/modelDiscovery.js', () => ({
  isReasoningCapable: (model: string) => model === 'mistral-medium-2604',
}));

const mockStreamWithReasoning = vi.fn();
vi.mock('../../../services/ai/openAiReasoningStream.js', () => ({
  isReasoningStreamModel: (provider: string, model: string) =>
    (provider === 'melious' &&
      (model === 'gemma-4-31b:balanced' || model === 'gemma-4-31b:speed')) ||
    (provider === 'litellm' && (model === 'verdigado-think' || model === 'verdigado-pro')),
  streamWithReasoning: (...args: unknown[]) => mockStreamWithReasoning(...args),
  ReasoningStreamUnavailableError: class ReasoningStreamUnavailableError extends Error {
    status: number;
    constructor(provider: string, status: number, body: string) {
      super(`${provider} reasoning stream unavailable: ${status} ${body}`);
      this.name = 'ReasoningStreamUnavailableError';
      this.status = status;
    }
  },
}));

const mockPickHealthyTarget = vi.fn((..._args: unknown[]) => null as unknown);
vi.mock('../../../services/ai/modelSiblings.js', () => ({
  pickHealthyTarget: (...args: unknown[]) => mockPickHealthyTarget(...args),
}));

vi.mock('./messageHelpers.js', () => ({
  sanitizeContentPartsForModel: (m: unknown) => m,
  stripEmptyAssistantMessages: (m: unknown) => m,
}));

vi.mock('./sseHelpers.js', () => ({
  PROGRESS_MESSAGES: { streamInterrupted: 'stream interrupted' },
}));

vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

const { ReasoningStreamUnavailableError } =
  await import('../../../services/ai/openAiReasoningStream.js');

/** Aus dem 'ai'-Mock oben — dieselbe Klasse, die `classifyProviderError` prüft. */
const { APICallError } = (await import('ai')) as unknown as {
  APICallError: new (init: { message: string; statusCode?: number }) => Error;
};

const {
  messagesForLane,
  resolveModel,
  streamWithFallback,
  streamForResolution,
  getFirstTokenDeadlineMs,
  thinksOnThisLane,
} = await import('./responseStreamingService.js');

const { TRUNCATION_NOTE } = await import('./turnAbortOutcome.js');
const { prefillAllowanceMs } = await import('./prefillAllowance.js');
const { isModelSlow, _resetModelHealthForTests } =
  await import('../../../services/ai/modelHealth.js');

// ─── Helpers ────────────────────────────────────────────────────────────────

interface SentEvent {
  event: string;
  data: unknown;
}

function makeSse() {
  const events: SentEvent[] = [];
  let ended = false;
  return {
    events,
    send: (event: string, data: unknown) => {
      events.push({ event, data });
    },
    end: () => {
      ended = true;
    },
    isEnded: () => ended,
  };
}

type SseWriterArg = ReturnType<typeof makeSse>;

/** stream that emits the given parts, then completes. */
function streamOf(parts: Array<Record<string, unknown>>) {
  return {
    stream: (async function* () {
      for (const part of parts) yield part;
    })(),
  };
}

/** stream whose first part never arrives (hung upstream). */
function hungStream() {
  return {
    stream: (async function* () {
      await new Promise(() => {});
      yield { type: 'text-delta', text: 'unreachable' };
    })(),
  };
}

/**
 * A model that THINKS out loud past the deadline before answering: reasoning
 * deltas every 15s for 45s, then the answer. Healthy, just slow — the shape
 * that used to be killed at 20s on both lanes in a row.
 */
function slowThinkerThenAnswer() {
  return {
    stream: (async function* () {
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r, 15_000));
        yield { type: 'reasoning-delta', text: `denkt ${i}` };
      }
      yield { type: 'text-delta', text: 'Die Antwort.' };
    })(),
  };
}

/** Emits reasoning once, then goes silent forever — genuinely hung. */
function reasoningThenSilence() {
  return {
    stream: (async function* () {
      yield { type: 'reasoning-delta', text: 'denkt' };
      await new Promise(() => {});
      yield { type: 'text-delta', text: 'unreachable' };
    })(),
  };
}

/** Emits a first token (clears the first-token deadline) then hangs in Phase 2. */
function firstTokenThenHang() {
  return {
    stream: (async function* () {
      yield { type: 'text-delta', text: 'Anfang ' };
      await new Promise(() => {});
      yield { type: 'text-delta', text: 'unreachable' };
    })(),
  };
}

const MESSAGES = [{ role: 'user', content: 'Hallo' }];

type Resolution = Parameters<typeof streamForResolution>[0]['resolution'];

function makeResolution(
  overrides: Partial<Omit<Resolution, 'model'>> & {
    model?: { provider: string; model: string };
  } = {}
): Resolution {
  const { model = { provider: 'mistral', model: 'mistral-medium-2604' }, ...rest } = overrides;
  return {
    // streamText is mocked — the model is only an identity, never called.
    model: model as unknown as Resolution['model'],
    provider: 'mistral',
    modelName: 'mistral-medium-2604',
    reasoningEffort: 'off',
    fromAutoPolicy: false,
    ...rest,
  };
}

function runStream(
  resolution: ReturnType<typeof makeResolution>,
  sse: SseWriterArg,
  salvage?: () => string | null
) {
  return streamWithFallback({
    primary: resolution,
    messages: { primary: MESSAGES, window: null, rebuild: () => MESSAGES },
    buildStream: (r, messages) =>
      streamForResolution({
        resolution: r,
        messages,
        maxTokens: 1000,
        temperature: 0.7,
        sse: sse as never,
      }),
    sse: sse as never,
    ...(salvage && { salvage }),
  });
}

function textDeltas(sse: SseWriterArg): string[] {
  return sse.events
    .filter((e) => e.event === 'text_delta')
    .map((e) => (e.data as { text: string }).text);
}

beforeEach(() => {
  mockStreamText.mockReset();
  mockIsVisionCapable.mockReset().mockReturnValue(true);
  mockResolveModelTuple.mockReset();
  mockStreamWithReasoning.mockReset();
  mockGetModel.mockReset();
  mockPickHealthyTarget.mockReset().mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── getFirstTokenDeadlineMs ────────────────────────────────────────────────

describe('getFirstTokenDeadlineMs', () => {
  it('gives reasoning-stream models the longest deadline (but not so long a hang stalls the turn)', () => {
    // Cut 45s→20s: a hanging verdigado-think used to make the user wait 45s
    // before the sibling fallback even started (observed 86s turn).
    expect(getFirstTokenDeadlineMs('melious', 'gemma-4-31b:balanced')).toBe(20_000);
    expect(getFirstTokenDeadlineMs('litellm', 'verdigado-think')).toBe(20_000);
    expect(getFirstTokenDeadlineMs('litellm', 'verdigado-pro')).toBe(20_000);
  });

  it('defaults to 20s', () => {
    expect(getFirstTokenDeadlineMs('mistral', 'mistral-medium-2604')).toBe(20_000);
  });

  // Bis zum 01.09.2026 stand hier `('litellm', 'gemma') → 30_000` und war
  // grün, weil der Test den Zweig selbst aufrief. Erreichbar war er nicht:
  // keine Lane in AVAILABLE_MODELS deklariert noch `provider: 'litellm'`, seit
  // die Gemma-Lane am 21.08.2026 auf Cortecs zog. Ein Prüfmittel, das seinen
  // Zweig selbst am Leben hält, bewacht nichts — es verdeckt.
  it('holds the Gemma answer lane to the ordinary deadline — its host is Cortecs, not LiteLLM', () => {
    expect(getFirstTokenDeadlineMs('cortecs', 'gemma-4-31b-it', false)).toBe(20_000);
    // Auch der F0-Altname darf keine Sonderfrist zurückbringen.
    expect(getFirstTokenDeadlineMs('litellm', 'gemma')).toBe(20_000);
  });
});

// ─── resolveModel ───────────────────────────────────────────────────────────

describe('resolveModel', () => {
  const agentConfig = { provider: 'mistral', model: 'mistral-medium-2604' };

  it('flags an unknown modelId and answers through the auto policy', async () => {
    mockResolveModelTuple.mockImplementation(async (id: string) =>
      id === 'no-such-model' ? null : { provider: 'melious', model: 'gemma-4-31b:balanced' }
    );
    const resolution = await resolveModel(agentConfig, 'no-such-model', 'req_test');
    expect(resolution.unknownModelId).toBe('no-such-model');
    expect(resolution.provider).toBe('melious');
    expect(resolution.modelName).toBe('gemma-4-31b:balanced');
  });

  it("never answers on an agent's stored provider and model", async () => {
    const stored = { provider: 'greenpt', model: 'agent-chosen-model' };
    mockResolveModelTuple.mockResolvedValue(null);
    for (const modelId of ['no-such-model', undefined, 'auto']) {
      mockGetModel.mockClear();
      const resolution = await resolveModel(stored, modelId, 'req_test');
      expect(resolution.modelName).not.toBe('agent-chosen-model');
      expect(JSON.stringify(mockGetModel.mock.calls)).not.toContain('agent-chosen-model');
    }
  });

  it('uses the resolved tuple for a known modelId without flagging', async () => {
    mockResolveModelTuple.mockResolvedValue({ provider: 'melious', model: 'gemma-4-31b:balanced' });
    const resolution = await resolveModel(agentConfig, 'gemma-4', 'req_test');
    expect(resolution.unknownModelId).toBeUndefined();
    expect(resolution.provider).toBe('melious');
    expect(resolution.modelName).toBe('gemma-4-31b:balanced');
  });

  // 18.11.2026: Ultra at a blanket `high` reasoned 17–37k characters per turn
  // and ran writing turns out of their budget.
  it('grades the reasoning of an Ultra selection like auto does', async () => {
    mockResolveModelTuple.mockResolvedValue({ provider: 'mistral', model: 'mistral-large-4' });
    const writing = await resolveModel(agentConfig, 'gruenerator-ultra', 'req_test', {
      intent: 'agentic',
      demotedFromProse: 'produktion',
      complexity: 'moderate',
    });
    expect(writing.modelName).toBe('mistral-large-4');
    expect(writing.fromAutoPolicy).toBe(false);
    expect(writing.reasoningEffort).toBe('off');

    const editing = await resolveModel(agentConfig, 'gruenerator-ultra', 'req_test', {
      intent: 'edit_current_doc',
      complexity: 'complex',
    });
    expect(editing.reasoningEffort).toBe('on');
  });

  it('grades the reasoning of a Klein selection like auto does', async () => {
    mockResolveModelTuple.mockResolvedValue({ provider: 'melious', model: 'gemma-4-31b:eco' });
    const direct = await resolveModel(agentConfig, 'gruenerator-small', 'req_test', {
      intent: 'direct',
      complexity: 'simple',
    });
    expect(direct.reasoningEffort).toBe('off');

    const thorough = await resolveModel(agentConfig, 'gruenerator-small', 'req_test', {
      intent: 'direct',
      complexity: 'simple',
      reasoningPreference: 'on',
    });
    expect(thorough.reasoningEffort).toBe('on');
  });

  it('never thinks on a Speed selection, whatever the task', async () => {
    mockResolveModelTuple.mockResolvedValue({ provider: 'mistral', model: 'mistral-5-nano' });
    const resolution = await resolveModel(agentConfig, 'gruenerator-speed', 'req_test', {
      intent: 'edit_current_doc',
      complexity: 'complex',
    });
    expect(resolution.modelName).toBe('mistral-5-nano');
    expect(resolution.reasoningEffort).toBe('off');
  });

  it('keeps thinking on for the other explicit selections', async () => {
    mockResolveModelTuple.mockResolvedValue({ provider: 'melious', model: 'gemma-4-31b:balanced' });
    const resolution = await resolveModel(agentConfig, 'gemma-4', 'req_test', {
      intent: 'produktion',
    });
    expect(resolution.reasoningEffort).toBe('on');
  });

  describe('„Gründlich nachdenken“ (reasoningPreference)', () => {
    it("'on' never makes Speed think, whichever model carries it", async () => {
      mockResolveModelTuple.mockResolvedValue({ provider: 'mistral', model: 'mistral-5-nano' });
      for (const lane of ['gruenerator-speed', 'gruenerator-speed:gemma-speed']) {
        const speed = await resolveModel(agentConfig, lane, 'req_test', {
          reasoningPreference: 'on',
        });
        expect(speed.reasoningEffort).toBe('off');
      }
    });

    it("'on' thinks on an auto turn the rule graded off", async () => {
      mockResolveModelTuple.mockResolvedValue({
        provider: 'melious',
        model: 'gemma-4-31b:balanced',
      });
      const auto = await resolveModel(agentConfig, 'auto', 'req_test', {
        intent: 'agentic',
        reasoningPreference: 'on',
      });
      expect(auto.reasoningEffort).toBe('on');
    });

    it("'on' never makes Bienenelfe think, whichever lane carries it", async () => {
      mockResolveModelTuple.mockResolvedValue({
        provider: 'hetzner',
        model: 'Aleph-Alpha/Bienenelfe-1',
      });
      const resolution = await resolveModel(agentConfig, 'gruenerator-test', 'req_test', {
        reasoningPreference: 'on',
      });
      expect(resolution.reasoningEffort).toBe('off');
    });

    it("'max' reaches only the lanes with a step above 'on'", async () => {
      mockResolveModelTuple.mockResolvedValue({ provider: 'mistral', model: 'mistral-5-flash' });
      for (const [lane, setting] of [
        ['gruenerator-ultra', 'max'],
        ['gruenerator-ultra:inkling-small', 'max'],
        ['gruenerator-panda', 'max'],
        ['gruenerator-small', 'off'],
        ['auto', 'off'],
        ['gruenerator-speed', 'off'],
      ]) {
        const resolution = await resolveModel(agentConfig, lane, 'req_test', {
          intent: 'direct',
          reasoningPreference: 'max',
        });
        expect(resolution.reasoningEffort, lane).toBe(setting);
      }
    });

    it("'off' silences an explicit selection that thinks by default", async () => {
      mockResolveModelTuple.mockResolvedValue({
        provider: 'melious',
        model: 'gemma-4-31b:balanced',
      });
      const resolution = await resolveModel(agentConfig, 'gemma-4', 'req_test', {
        intent: 'produktion',
        reasoningPreference: 'off',
      });
      expect(resolution.reasoningEffort).toBe('off');
    });

    it("'auto' and no preference leave the rule alone", async () => {
      mockResolveModelTuple.mockResolvedValue({ provider: 'mistral', model: 'mistral-5-nano' });
      for (const reasoningPreference of ['auto', null] as const) {
        const resolution = await resolveModel(agentConfig, 'gruenerator-speed', 'req_test', {
          reasoningPreference,
        });
        expect(resolution.reasoningEffort).toBe('off');
      }
    });
  });
});

// ─── Fallback lane with a smaller window (#4198) ─────────────────────────────

describe('messagesForLane', () => {
  const rebuild = (window: number) => `rebuilt for ${window}`;

  it('rebuilds for a lane whose window is smaller than the primary’s', () => {
    // mistral-medium-3.5 (262k) → gemma-4 (128k): the primary's prompt would
    // reach berget or a different model on Cortecs (gemmaHosts.ts).
    expect(
      messagesForLane(
        { modelName: 'gemma-4-31b-it', contextWindow: 128_000 },
        262_144,
        'primary',
        rebuild
      )
    ).toBe('rebuilt for 128000');
  });

  it('keeps the primary messages for the primary itself and for a lane at least as large', () => {
    expect(
      messagesForLane({ modelName: 'm', contextWindow: 262_144 }, 262_144, 'primary', rebuild)
    ).toBe('primary');
    expect(
      messagesForLane({ modelName: 'm', contextWindow: 262_144 }, 128_000, 'primary', rebuild)
    ).toBe('primary');
  });

  it('keeps the primary messages when either window is unknown', () => {
    expect(messagesForLane({ modelName: 'm' }, 262_144, 'primary', rebuild)).toBe('primary');
    expect(
      messagesForLane({ modelName: 'm', contextWindow: 128_000 }, null, 'primary', rebuild)
    ).toBe('primary');
  });
});

describe('streamWithFallback — every attempt gets messages for its own window', () => {
  it('rebuilds the prompt for a fallback with a smaller window (#4198)', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(503) }]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const seen: Array<[number | undefined, string]> = [];
    const sse = makeSse();
    const result = await streamWithFallback({
      primary: makeResolution({
        contextWindow: 262_144,
        sibling: { provider: 'cortecs', model: 'gemma-4-31b-it', contextWindow: 128_000 },
      }),
      messages: {
        primary: 'for 262144',
        window: 262_144,
        rebuild: (window: number) => `for ${window}`,
      },
      buildStream: (r, messages) => {
        seen.push([r.contextWindow, messages]);
        return streamForResolution({
          resolution: r,
          messages: MESSAGES,
          temperature: 0.7,
          sse: sse as never,
        });
      },
      sse: sse as never,
    });
    expect(result).toBe('vom Sibling');
    expect(seen).toEqual([
      [262_144, 'for 262144'],
      [128_000, 'for 128000'],
    ]);
  });
});

describe('resolveModel — an image turn’s fallback must see (#4200)', () => {
  const agentConfig = { provider: 'mistral', model: 'mistral-medium-2604' };
  const VISION_FALLBACK = { provider: 'mistral', model: 'mistral-medium-2604' };

  it('swaps to the seeing sibling and its window, the vision model takes the fallback', async () => {
    // Gemma answer lane: Cortecs is blind, Melious sees. The blind side must
    // not stay as fallback — it would be replayed the same image parts.
    mockIsVisionCapable.mockImplementation((model: string) => model !== 'blind-model');
    mockResolveModelTuple.mockResolvedValue({
      provider: 'cortecs',
      model: 'blind-model',
      contextWindow: 200_000,
      sibling: { provider: 'melious', model: 'seeing-model', contextWindow: 128_000 },
    });
    const resolution = await resolveModel(agentConfig, 'gemma-4', 'req_test', {
      hasImages: true,
    });
    expect(resolution.modelName).toBe('seeing-model');
    expect(resolution.contextWindow).toBe(128_000);
    expect(resolution.sibling).toEqual(VISION_FALLBACK);
  });

  it('replaces a blind sibling behind a seeing primary', async () => {
    mockIsVisionCapable.mockImplementation((model: string) => model !== 'blind-model');
    mockResolveModelTuple.mockResolvedValue({
      provider: 'melious',
      model: 'seeing-model',
      contextWindow: 128_000,
      sibling: { provider: 'cortecs', model: 'blind-model', contextWindow: 128_000 },
    });
    const resolution = await resolveModel(agentConfig, 'gemma-melious', 'req_test', {
      hasImages: true,
    });
    expect(resolution.modelName).toBe('seeing-model');
    expect(resolution.sibling).toEqual(VISION_FALLBACK);
  });

  it('keeps a blind sibling when the images stay out of the prompt', async () => {
    // image_edit narrates from BILDVERGLEICH text; no image parts are sent.
    mockIsVisionCapable.mockImplementation((model: string) => model !== 'blind-model');
    const tuple = {
      provider: 'melious',
      model: 'seeing-model',
      contextWindow: 128_000,
      sibling: { provider: 'cortecs', model: 'blind-model', contextWindow: 128_000 },
    };
    mockResolveModelTuple.mockResolvedValue(tuple);
    const editTurn = await resolveModel(agentConfig, 'gemma-melious', 'req_test', {
      hasImages: true,
      intent: 'image_edit',
    });
    expect(editTurn.sibling).toEqual(tuple.sibling);
    const textTurn = await resolveModel(agentConfig, 'gemma-melious', 'req_test');
    expect(textTurn.sibling).toEqual(tuple.sibling);
  });

  it('drops a blind sibling when the primary already is the vision model', async () => {
    mockIsVisionCapable.mockImplementation((model: string) => model === 'mistral-medium-2604');
    mockResolveModelTuple.mockResolvedValue({
      provider: 'mistral',
      model: 'mistral-medium-2604',
      contextWindow: 262_144,
      sibling: { provider: 'cortecs', model: 'blind-model', contextWindow: 128_000 },
    });
    const resolution = await resolveModel(agentConfig, 'mistral-medium-3.5', 'req_test', {
      hasImages: true,
    });
    expect(resolution.modelName).toBe('mistral-medium-2604');
    expect(resolution.sibling).toBeUndefined();
  });
});

// ─── streamWithFallback × streamForResolution ───────────────────────────────

// ─── Eine Lesart von reasoningEffort ────────────────────────────────────────

describe('thinksOnThisLane', () => {
  it('on denkt auf jeder Lane, die denken kann', () => {
    expect(thinksOnThisLane('mistral', 'mistral-medium-2604', 'on')).toBe(true);
    expect(thinksOnThisLane('melious', 'gemma-4-31b:balanced', 'on')).toBe(true);
    expect(thinksOnThisLane('litellm', 'verdigado-pro', 'on')).toBe(true);
  });

  it('off heißt überall off', () => {
    expect(thinksOnThisLane('mistral', 'mistral-medium-2604', 'off')).toBe(false);
    expect(thinksOnThisLane('melious', 'gemma-4-31b:balanced', 'off')).toBe(false);
  });

  it('ein Mistral-Modell ohne Reasoning denkt auch bei on nicht', () => {
    expect(thinksOnThisLane('mistral', 'pixtral-large-latest', 'on')).toBe(false);
  });
});

describe('Mistral-Lane: Denken über die SDK', () => {
  const agentConfig = { provider: 'mistral', model: 'mistral-medium-2604' };

  /**
   * Das Ausweich-Veto reist mit — sonst greift es genau dort nicht, wo der
   * Ausfall beobachtet wurde.
   *
   * Am Proxy nachgemessen (19.08.2026) liegt hinter `litellm/verdigado-pro`
   * das Modell `gpt-oss:120b-ctx128k`, das `AVOID_AS_SYNTH` vom Schreiben der
   * Antwort ausschliesst. `resolveModel` wählt die Lane, die die Antwort
   * schreibt; wird sie als zäh vermerkt, sucht `modelSiblings` ein Ersatzpaar
   * und fand ohne dieses Veto genau jenes Modell. Im Abnahmelauf landete
   * dadurch Planer-Text beim Menschen („We will call gruenerator_search …").
   */
  it('gibt der Ausweichkette das Veto gegen ein nicht-schreibfähiges Modell mit', async () => {
    mockResolveModelTuple.mockResolvedValue(null);
    await resolveModel(agentConfig, undefined, 'req_test', {
      surface: 'notebook',
      complexity: 'simple',
    });
    const accept = mockGetModel.mock.calls.at(-1)?.[2]?.acceptTarget as
      ((t: { model: string }) => boolean) | undefined;
    expect(accept).toBeTypeOf('function');
    expect(accept?.({ model: 'verdigado-pro' })).toBe(false);
    expect(accept?.({ model: 'gpt-oss:120b-ctx128k' })).toBe(false);
    expect(accept?.({ model: 'gemma4-31b' })).toBe(true);
    expect(accept?.({ model: 'mistral-medium-2604' })).toBe(true);
  });

  it('fragt bei off kein Reasoning an', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await streamForResolution({
      resolution: makeResolution({ reasoningEffort: 'off' }),
      messages: MESSAGES,
      temperature: 0.2,
      sse: makeSse() as never,
    });
    expect(mockStreamWithReasoning).not.toHaveBeenCalled();
    expect(mockStreamText.mock.calls[0][0].providerOptions).toBeUndefined();
  });

  it('denkt bei on über die SDK, nicht über den Roh-Pfad', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    const text = await streamForResolution({
      resolution: makeResolution({ reasoningEffort: 'on' }),
      messages: MESSAGES,
      temperature: 0.2,
      sse: makeSse() as never,
    });
    expect(text).toBe('ok');
    expect(mockStreamWithReasoning).not.toHaveBeenCalled();
    expect(mockStreamText.mock.calls[0][0].providerOptions).toEqual({
      mistral: { reasoningEffort: 'high' },
    });
  });

  it('sendet den promptCacheKey auf der Mistral-Lane, allein und neben dem Denken', async () => {
    mockStreamText.mockImplementation(() => streamOf([{ type: 'text-delta', text: 'ok' }]));
    await streamForResolution({
      resolution: makeResolution({ reasoningEffort: 'off' }) as never,
      messages: MESSAGES,
      temperature: 0.2,
      sse: makeSse() as never,
      promptCacheKey: 'k1',
    });
    expect(mockStreamText.mock.calls[0][0].providerOptions).toEqual({
      mistral: { promptCacheKey: 'k1' },
    });

    await streamForResolution({
      resolution: makeResolution({ reasoningEffort: 'on' }) as never,
      messages: MESSAGES,
      temperature: 0.2,
      sse: makeSse() as never,
      promptCacheKey: 'k1',
    });
    expect(mockStreamText.mock.calls[1][0].providerOptions).toEqual({
      mistral: { reasoningEffort: 'high', promptCacheKey: 'k1' },
    });
  });

  it('sendet keinen promptCacheKey an andere Anbieter', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await streamForResolution({
      resolution: makeResolution({
        provider: 'cortecs',
        modelName: 'gpt-oss-120b',
        reasoningEffort: 'off',
      }) as never,
      messages: MESSAGES,
      temperature: 0.2,
      sse: makeSse() as never,
      promptCacheKey: 'k1',
    });
    expect(mockStreamText.mock.calls[0][0].providerOptions).toBeUndefined();
  });
});

// ─── Ausgabedecke ───────────────────────────────────────────────────────────

describe('clampToModelOutputLimit', () => {
  /** Ein Zug, der die Decke des Modells überschreitet — die Notebook-Stufen
   *  `deep`/`ultra` fordern 40.000, Mistral Medium 3.5 nimmt 16.384. */
  function runWithMaxTokens(resolution: ReturnType<typeof makeResolution>, maxTokens: number) {
    return streamForResolution({
      resolution,
      messages: MESSAGES,
      maxTokens,
      temperature: 0.2,
      sse: makeSse() as never,
    });
  }

  it('kürzt eine Anforderung über der Modell-Decke, statt den Aufruf 400en zu lassen', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await runWithMaxTokens(makeResolution(), 40_000);
    expect(mockStreamText.mock.calls[0][0].maxOutputTokens).toBe(16_384);
  });

  it('lässt eine Anforderung unterhalb der Decke unangetastet', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await runWithMaxTokens(makeResolution(), 8_000);
    expect(mockStreamText.mock.calls[0][0].maxOutputTokens).toBe(8_000);
  });

  it('deckelt ein Modell ohne bekannte Decke nicht — der Anbieter entscheidet', async () => {
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await runWithMaxTokens(
      makeResolution({ provider: 'cortecs', modelName: 'gpt-oss-120b' }),
      40_000
    );
    expect(mockStreamText.mock.calls[0][0].maxOutputTokens).toBe(40_000);
  });

  it('ein zäh vermerkter Denk-Primär denkt auf dem Ausweichziel weiter (#5413)', async () => {
    mockPickHealthyTarget.mockReturnValueOnce({ provider: 'melious', model: 'gemma-4-31b:speed' });
    mockStreamWithReasoning.mockImplementation(async function* () {
      yield { type: 'text', delta: 'ok' };
    });
    await runWithMaxTokens(
      makeResolution({
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        reasoningEffort: 'on',
      }),
      1000
    );
    expect(mockPickHealthyTarget.mock.calls[0]?.slice(0, 2)).toEqual([
      'melious',
      'gemma-4-31b:balanced',
    ]);
    expect(mockStreamWithReasoning.mock.calls[0][0]).toMatchObject({
      provider: 'melious',
      model: 'gemma-4-31b:speed',
    });
  });

  it('denkt das Ausweichziel nicht über den Roh-Pfad, fährt der Zug über die SDK', async () => {
    mockPickHealthyTarget.mockReturnValueOnce({ provider: 'mistral', model: 'mistral-large-4' });
    mockStreamText.mockReturnValue(streamOf([{ type: 'text-delta', text: 'ok' }]));
    await runWithMaxTokens(
      makeResolution({
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        reasoningEffort: 'on',
      }),
      1000
    );
    expect(mockStreamWithReasoning).not.toHaveBeenCalled();
    expect(mockStreamText).toHaveBeenCalledOnce();
  });

  it('gilt auch auf dem Reasoning-Pfad, der nicht über die AI SDK läuft', async () => {
    mockStreamWithReasoning.mockImplementation(async function* () {
      yield { type: 'text', delta: 'ok' };
    });
    await runWithMaxTokens(
      makeResolution({
        provider: 'litellm',
        modelName: 'verdigado-pro',
        reasoningEffort: 'on',
      }),
      40_000
    );
    // verdigado-pro hat keine Decke; die Zahl muss unverändert ankommen.
    expect(mockStreamWithReasoning.mock.calls[0][0].maxTokens).toBe(40_000);
  });
});

describe('streamWithFallback', () => {
  it('happy path: accumulates text deltas and emits them in order', async () => {
    mockStreamText.mockReturnValue(
      streamOf([
        { type: 'text-delta', text: 'Hallo ' },
        { type: 'text-delta', text: 'Welt' },
      ])
    );
    const sse = makeSse();
    const result = await runStream(makeResolution(), sse);
    expect(result).toBe('Hallo Welt');
    expect(textDeltas(sse)).toEqual(['Hallo ', 'Welt']);
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
    expect(sse.isEnded()).toBe(false);
  });

  it('falls back to the sibling on first-token timeout', async () => {
    vi.useFakeTimers();
    mockStreamText
      .mockReturnValueOnce(hungStream())
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse
    );
    await vi.advanceTimersByTimeAsync(20_000);
    const result = await resultPromise;
    expect(result).toBe('vom Sibling');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    expect(fallback).toBeDefined();
    expect((fallback!.data as { reason: string }).reason).toBe('first_token_timeout');
  });

  it('waits out the read-in of a long Mistral prompt before calling the lane dead', async () => {
    // Gemessen 22.10.2026: Ultra brauchte für 191k Tokens 45,7 s bis zum ersten
    // Delta und schwieg die ganze Zeit — die nackte 20-s-Frist schickte jeden
    // solchen Zug an die 128k-Ausweich-Lane (prefillAllowance.ts).
    vi.useFakeTimers();
    const long = [{ role: 'user', content: 'x'.repeat(400_000 * 3.5) }];
    mockStreamText
      .mockReturnValueOnce(hungStream())
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();
    const resultPromise = streamWithFallback({
      primary: makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      messages: { primary: long, window: null, rebuild: () => long },
      buildStream: (r, messages) =>
        streamForResolution({
          resolution: r,
          messages,
          maxTokens: 1000,
          temperature: 0.7,
          sse: sse as never,
        }),
      sse: sse as never,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sse.events.find((e) => e.event === 'fallback')).toBeUndefined();
    // Still nach Grundfrist PLUS Einlesen: dann ist es ein Hänger.
    await vi.advanceTimersByTimeAsync(prefillAllowanceMs('mistral', long[0]!.content.length));
    expect(await resultPromise).toBe('vom Sibling');
  });

  it('lets a model that thinks past the deadline finish — reasoning is proof of life', async () => {
    // The live failure this closes: a research turn on verdigado-think died at
    // exactly 20s, fell back to its Gemma sibling (also a reasoning lane, same
    // reasoning=medium) and died at exactly 20s again. The fallback could not
    // help, because a fixed one-shot deadline kills every long thinking phase.
    vi.useFakeTimers();
    mockStreamText.mockReturnValue(slowThinkerThenAnswer());
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse
    );
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await resultPromise).toBe('Die Antwort.');
    // No fallback: the primary was alive the whole time and answered.
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
    expect(sse.events.filter((e) => e.event === 'reasoning_delta')).toHaveLength(3);
  });

  it('still falls back when the model goes silent AFTER reasoning', async () => {
    // Rearm, don't disarm: one reasoning token used to buy immunity for the
    // rest of the turn, leaving only the 180s wall clock to catch a hang.
    vi.useFakeTimers();
    mockStreamText
      .mockReturnValueOnce(reasoningThenSilence())
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse
    );
    await vi.advanceTimersByTimeAsync(25_000);

    expect(await resultPromise).toBe('vom Sibling');
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(true);
  });

  it('ships the salvaged answer instead of an error when BOTH lanes are dead', async () => {
    // Live failure: a research turn retrieved 20 citations and a 1351-char
    // synthesis, then both lanes hit first_token_timeout writing the two
    // sentences of framing — and the finished, paid-for answer was discarded.
    vi.useFakeTimers();
    mockStreamText.mockReturnValue(hungStream());
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse,
      () => 'Der Anteil erneuerbarer Energien lag 2024 bei 87 Prozent.'
    );
    await vi.advanceTimersByTimeAsync(60_000);
    const result = await resultPromise;

    expect(result).toBe('Der Anteil erneuerbarer Energien lag 2024 bei 87 Prozent.');
    expect(textDeltas(sse)).toEqual(['Der Anteil erneuerbarer Energien lag 2024 bei 87 Prozent.']);
    // Exactly one representation: the answer. No error banner beside it.
    expect(sse.events.some((e) => e.event === 'error')).toBe(false);
    expect(sse.isEnded()).toBe(false);
  });

  it('still errors when there is nothing to salvage', async () => {
    vi.useFakeTimers();
    mockStreamText.mockReturnValue(hungStream());
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse,
      () => null
    );
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await resultPromise).toBeNull();
    expect(sse.events.some((e) => e.event === 'error')).toBe(true);
  });

  // Vorher: „does not time out before the provider-specific deadline (litellm
  // 30s)" — die Sonderfrist gibt es seit dem 01.09.2026 nicht mehr, und ihr
  // Zweig war zuletzt unerreichbar (keine Lane deklariert `provider:
  // 'litellm'`). Erhalten bleibt die Hälfte, die etwas aussagt: die Frist wird
  // ABGEWARTET und nicht vorzeitig gerissen — nur eben die gewöhnliche, auf
  // dem Host, der die Lane wirklich bedient.
  it('waits out the full 20s deadline on the Gemma answer lane before switching', async () => {
    vi.useFakeTimers();
    mockStreamText
      .mockReturnValueOnce(hungStream())
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'fallback' }]));
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({
        provider: 'cortecs',
        modelName: 'gemma-4-31b-it',
        sibling: { provider: 'mistral', model: 'mistral-medium-2604' },
      }),
      sse
    );
    await vi.advanceTimersByTimeAsync(19_000);
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    await resultPromise;
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(true);
  });

  it('caps Phase 2 with a turn wall-clock (never cleared) so a slow drain cannot run forever', async () => {
    vi.useFakeTimers();
    // First token arrives → first-token deadline is cleared; then Phase 2 hangs.
    mockStreamText.mockReturnValue(firstTokenThenHang());
    const sse = makeSse();
    void runStream(makeResolution(), sse);
    // let the generator yield its first token and clear the deadline
    await vi.advanceTimersByTimeAsync(0);
    const composed = (mockStreamText.mock.calls[0][0] as { abortSignal: AbortSignal }).abortSignal;
    expect(composed.aborted).toBe(false);
    // Advance past the 180s single-pass wall-clock — the un-cleared ceiling fires.
    await vi.advanceTimersByTimeAsync(180_000);
    expect(composed.aborted).toBe(true);
  });

  it('falls back when the primary completes without any content', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'Antwort' }]));
    const sse = makeSse();
    const result = await runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse
    );
    expect(result).toBe('Antwort');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    expect((fallback!.data as { reason: string }).reason).toBe('empty_completion');
  });

  it('ends the stream with an error when no sibling is configured', async () => {
    mockStreamText.mockReturnValueOnce(streamOf([]));
    const sse = makeSse();
    const result = await runStream(makeResolution(), sse);
    expect(result).toBeNull();
    expect(sse.events.some((e) => e.event === 'error')).toBe(true);
    expect(sse.isEnded()).toBe(true);
  });

  it('ends the stream with an error when the fallback also fails', async () => {
    mockStreamText.mockReturnValueOnce(streamOf([])).mockReturnValueOnce(streamOf([]));
    const sse = makeSse();
    const result = await runStream(
      makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } }),
      sse
    );
    expect(result).toBeNull();
    expect(sse.events.some((e) => e.event === 'error')).toBe(true);
    expect(sse.isEnded()).toBe(true);
  });

  it('a reasoning delta keeps the model alive past the deadline', async () => {
    vi.useFakeTimers();
    mockStreamText.mockReturnValueOnce(
      streamOf([
        { type: 'reasoning-delta', text: 'denke nach…' },
        { type: 'text-delta', text: 'Antwort nach langem Denken' },
      ])
    );
    const sse = makeSse();
    const resultPromise = runStream(makeResolution(), sse);
    await vi.advanceTimersByTimeAsync(25_000);
    const result = await resultPromise;
    expect(result).toBe('Antwort nach langem Denken');
    expect(sse.events.some((e) => e.event === 'reasoning_delta')).toBe(true);
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
  });
});

// ─── Upstream-Fehler vor dem ersten Token ───────────────────────────────────

/**
 * Ein 429/5xx vor dem ersten Token flog bis 19.08.2026 ROH an
 * `streamWithFallback` vorbei: kein StreamFailure, also kein Sibling-Versuch,
 * keine Salvage — der Zug erreichte den Client als `code:'internal'`, obwohl
 * der zweite Host hätte antworten können. So endete ein Bürgeranfragen-Zug mit
 * „Antwort konnte nicht generiert werden".
 *
 * Die Gegenprobe ist genauso wichtig: ein 4xx trägt denselben Payload zum
 * Sibling und bekäme dieselbe Absage, und ein Abbruch ist überhaupt kein
 * Upstream-Fehler — `classifyProviderError` stuft beide Abbruch-Arten als
 * `retryable` ein, also hinge ohne den Abbruch-Vorrang ein Sibling-Lauf an
 * jedem abgebrochenen Zug.
 */
function apiError(statusCode: number) {
  return new APICallError({ message: `upstream ${statusCode}`, statusCode });
}

describe('Upstream-Fehler vor dem ersten Token', () => {
  const withSibling = () =>
    makeResolution({ sibling: { provider: 'mistral', model: 'mistral-medium-2604' } });

  it('löst den Sibling-Fallback aus und meldet upstream_error', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(503) }]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();

    const result = await runStream(withSibling(), sse);

    expect(result).toBe('vom Sibling');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    expect(fallback).toBeDefined();
    expect((fallback!.data as { reason: string }).reason).toBe('upstream_error');
  });

  it('gilt auch für ein Anfragelimit (429)', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(429) }]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();

    expect(await runStream(withSibling(), sse)).toBe('vom Sibling');
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(true);
  });

  it('versucht bei einem 4xx KEINEN Sibling — derselbe Payload, dieselbe Absage', async () => {
    mockStreamText.mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(400) }]));
    const sse = makeSse();

    await expect(runStream(withSibling(), sse)).rejects.toThrow('upstream 400');
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
  });

  // Melious lehnt über ~131k Tokens sofort ab, Cortecs nimmt mehr (gemessen
  // 28.12.2026). Die Lane ist dabei gesund, also kein Vermerk.
  it('gibt einen zu grossen Prompt an den Sibling, ohne die Lane als zäh zu vermerken', async () => {
    const tooLong = Object.assign(apiError(400), {
      responseBody: '{"error":{"code":"context_length_exceeded"}}',
    });
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: tooLong }]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const resolution = withSibling();
    _resetModelHealthForTests();

    expect(await runStream(resolution, makeSse())).toBe('vom Sibling');
    expect(isModelSlow(resolution.provider, resolution.modelName)).toBe(false);
  });

  it('meldet provider_unavailable, wenn auch der Sibling stirbt', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(503) }]))
      .mockReturnValueOnce(streamOf([{ type: 'error', error: apiError(502) }]));
    const sse = makeSse();

    const result = await runStream(withSibling(), sse);

    expect(result).toBeNull();
    const error = sse.events.find((e) => e.event === 'error');
    expect((error!.data as { code: string }).code).toBe('provider_unavailable');
    expect(sse.isEnded()).toBe(true);
  });

  it('lässt einen Fehler NACH dem ersten Token unverändert — kein Token-Replay', async () => {
    mockStreamText.mockReturnValueOnce(
      streamOf([
        { type: 'text-delta', text: 'Anfang ' },
        { type: 'error', error: apiError(503) },
      ])
    );
    const sse = makeSse();

    const result = await runStream(withSibling(), sse);

    expect(result).toBeNull();
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
    const error = sse.events.find((e) => e.event === 'error');
    expect((error!.data as { code: string }).code).toBe('stream_interrupted');
  });

  it('der Roh-Reasoning-Pfad fällt bei 503 ebenfalls auf den Sibling', async () => {
    mockStreamWithReasoning.mockImplementationOnce(() => {
      throw new ReasoningStreamUnavailableError('melious', 503, 'upstream down');
    });
    mockStreamText.mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();

    const result = await runStream(
      makeResolution({
        model: { provider: 'melious', model: 'gemma-4-31b:balanced' },
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        reasoningEffort: 'on',
        // Sibling BEWUSST ohne Roh-Reasoning-Pfad: sonst liefe der zweite
        // Versuch im Mock erneut über streamWithReasoning statt über das SDK.
        sibling: { provider: 'mistral', model: 'mistral-medium-2604' },
      }),
      sse
    );

    expect(result).toBe('vom Sibling');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    expect((fallback!.data as { reason: string }).reason).toBe('upstream_error');
  });

  it('der Roh-Reasoning-Pfad fällt bei 400 NICHT auf den Sibling', async () => {
    mockStreamWithReasoning.mockImplementationOnce(() => {
      throw new ReasoningStreamUnavailableError('melious', 400, 'bad payload');
    });
    const sse = makeSse();

    await expect(
      runStream(
        makeResolution({
          model: { provider: 'melious', model: 'gemma-4-31b:balanced' },
          provider: 'melious',
          modelName: 'gemma-4-31b:balanced',
          reasoningEffort: 'on',
          sibling: { provider: 'mistral', model: 'mistral-medium-2604' },
        }),
        sse
      )
    ).rejects.toThrow(/400/);
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
  });
});

// ─── Abbruch: Uhr, Denk-Budget, Nutzer ──────────────────────────────────────

/**
 * Der Mock, ohne den die Uhr-Tests nichts beweisen: `firstTokenThenHang` oben
 * ignoriert das Abbruchsignal und endet nie — der Test dort konnte deshalb nur
 * prüfen, dass ein `AbortSignal` umkippt, nicht was danach passiert.
 *
 * Das echte AI SDK (7.0.58) stuft eine `DOMException/TimeoutError` als ABBRUCH
 * ein: es schiebt einen `abort`-Part in den Stream und schliesst ihn dann
 * regulär. Genau das bildet dieser Mock ab.
 */
function abortAware(pre: Array<Record<string, unknown>>, opts: { thinkEveryMs?: number } = {}) {
  return (args: { abortSignal: AbortSignal }) => ({
    stream: (async function* () {
      for (const part of pre) yield part;
      const { abortSignal } = args;
      if (opts.thinkEveryMs) {
        while (!abortSignal.aborted) {
          await new Promise((r) => setTimeout(r, opts.thinkEveryMs));
          if (abortSignal.aborted) break;
          yield { type: 'reasoning-delta', text: 'denkt weiter. ' };
        }
      } else {
        await new Promise<void>((resolve) => {
          if (abortSignal.aborted) return resolve();
          abortSignal.addEventListener('abort', () => resolve(), { once: true });
        });
      }
      yield { type: 'abort', reason: 'aborted' };
    })(),
  });
}

/** Roher Reasoning-Pfad: denkt, bis das Signal fällt — dann wirft er, wie ein
 *  abgebrochener `fetch`-Body es tut (kein `abort`-Part wie beim SDK). */
function reasoningStreamThatThinksUntilAbort() {
  return (params: { signal: AbortSignal }) => ({
    async *[Symbol.asyncIterator]() {
      while (true) {
        await new Promise((r) => setTimeout(r, 10_000));
        if (params.signal.aborted) {
          throw new DOMException('wall-clock exceeded', 'TimeoutError');
        }
        yield { type: 'reasoning', delta: 'denkt. ' };
      }
    },
  });
}

describe('Uhr-Abbruch verliert den Zug nicht mehr', () => {
  it('Phase 1: die Uhr ohne ein einziges Token ist ein Erst-Token-Timeout, kein leerer Upstream', async () => {
    vi.useFakeTimers();
    mockStreamText
      .mockImplementationOnce(abortAware([], { thinkEveryMs: 30_000 }))
      .mockImplementationOnce(() =>
        streamOf([{ type: 'text-delta', text: 'Antwort vom Sibling' }])
      );
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({
        reasoningEffort: 'off',
        sibling: { provider: 'mistral', model: 'mistral-medium-2604' },
      }),
      sse
    );
    await vi.advanceTimersByTimeAsync(200_000);
    expect(await resultPromise).toBe('Antwort vom Sibling');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    // Vorher: 'empty_completion' — der Abbruch sah aus wie ein leerer Upstream.
    expect((fallback!.data as { reason: string }).reason).toBe('first_token_timeout');
  });

  it('Phase 2: die halbe Antwort wird als unvollständig markiert statt als fertige gespeichert', async () => {
    vi.useFakeTimers();
    mockStreamText.mockImplementationOnce(
      abortAware([{ type: 'text-delta', text: 'Der Anfang der Antwort.' }])
    );
    const sse = makeSse();
    const resultPromise = runStream(makeResolution({ reasoningEffort: 'off' }), sse);
    await vi.advanceTimersByTimeAsync(200_000);
    const result = await resultPromise;
    expect(result).toContain('Der Anfang der Antwort.');
    expect(result).toContain(TRUNCATION_NOTE.trim());
    // Die Notiz ging AUCH über die Leitung — live und nach Reload dieselbe Warnung.
    expect(textDeltas(sse).join('')).toContain(TRUNCATION_NOTE.trim());
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(false);
  });

  it('SDK-Pfad: ein vom Anbieter abgerissener Strom gilt nicht als fertige Antwort', async () => {
    mockStreamText.mockImplementationOnce(() =>
      streamOf([
        { type: 'text-delta', text: 'Der Anfang der' },
        { type: 'finish', finishReason: 'interrupted' },
      ])
    );
    const sse = makeSse();
    const result = await runStream(makeResolution({ reasoningEffort: 'off' }), sse);
    expect(result).toContain('Der Anfang der');
    expect(result).toContain(TRUNCATION_NOTE.trim());
    expect(textDeltas(sse).join('')).toContain(TRUNCATION_NOTE.trim());
  });

  it('SDK-Pfad: ein regulär beendeter Strom bekommt keine Notiz', async () => {
    mockStreamText.mockImplementationOnce(() =>
      streamOf([
        { type: 'text-delta', text: 'Fertig.' },
        { type: 'finish', finishReason: 'stop' },
      ])
    );
    expect(await runStream(makeResolution({ reasoningEffort: 'off' }), makeSse())).toBe('Fertig.');
  });

  it('Roh-Pfad: ein abgerissener Strom gilt nicht als fertige Antwort', async () => {
    mockStreamWithReasoning.mockImplementationOnce(async function* () {
      yield { type: 'text', delta: 'Der Anfang der' };
      return { interrupted: true };
    });
    const sse = makeSse();
    const result = await runStream(
      makeResolution({
        provider: 'melious',
        modelName: 'gemma-4-31b:balanced',
        reasoningEffort: 'on',
      }),
      sse
    );
    expect(result).toContain('Der Anfang der');
    expect(result).toContain(TRUNCATION_NOTE.trim());
    expect(textDeltas(sse).join('')).toContain(TRUNCATION_NOTE.trim());
  });

  it('ein Nutzer-Abbruch löst KEINEN Sibling-Versuch aus', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    mockStreamText.mockImplementationOnce(abortAware([]));
    const sse = makeSse();
    const promise = streamForResolution({
      resolution: makeResolution({ reasoningEffort: 'off' }) as never,
      messages: MESSAGES,
      temperature: 0.7,
      sse: sse as never,
      signal: controller.signal,
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockStreamText).toHaveBeenCalledTimes(1);
  });
});

describe('Denk-Budget', () => {
  // Der Roh-Pfad gehört den Lanes mit eigenem Denk-Strom (hier Melious' Gemma).
  const MELIOUS_GEMMA = {
    model: { provider: 'melious', model: 'gemma-4-31b:balanced' },
    provider: 'melious',
    modelName: 'gemma-4-31b:balanced',
  };

  it('bricht endloses Denken ab und schreibt den Zug ohne Denken zu Ende (Roh-Pfad)', async () => {
    vi.useFakeTimers();
    mockStreamWithReasoning.mockImplementationOnce((params: { signal: AbortSignal }) =>
      reasoningStreamThatThinksUntilAbort()(params)
    );
    mockStreamText.mockImplementationOnce(() =>
      streamOf([{ type: 'text-delta', text: 'Die Übertragung, ungedacht.' }])
    );
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ ...MELIOUS_GEMMA, reasoningEffort: 'on' }),
      sse
    );
    // 120 s Denk-Budget < 280 s Turn-Uhr der denkenden Lane: das Budget greift zuerst.
    await vi.advanceTimersByTimeAsync(125_000);
    expect(await resultPromise).toBe('Die Übertragung, ungedacht.');
    // Zweiter Versuch OHNE Denken — sonst liefe er in dieselbe Schleife.
    expect(mockStreamText.mock.calls[0][0]).not.toHaveProperty('providerOptions');
    expect(sse.events.some((e) => e.event === 'reasoning_delta')).toBe(true);
  });

  it('bricht endloses Denken auch auf dem SDK-Pfad ab', async () => {
    vi.useFakeTimers();
    // Die Mistral-Lane denkt über die SDK (providerOptions)…
    mockStreamText
      .mockImplementationOnce(abortAware([], { thinkEveryMs: 10_000 }))
      .mockImplementationOnce(() =>
        streamOf([{ type: 'text-delta', text: 'Antwort ohne Denken' }])
      );
    const sse = makeSse();
    const resultPromise = runStream(makeResolution({ reasoningEffort: 'on' }), sse);
    await vi.advanceTimersByTimeAsync(125_000);
    expect(await resultPromise).toBe('Antwort ohne Denken');
    expect(mockStreamText.mock.calls[0][0]).toHaveProperty('providerOptions');
    expect(mockStreamText.mock.calls[1][0]).not.toHaveProperty('providerOptions');
  });

  it('gründliches Denken innerhalb des Budgets läuft unangetastet durch', async () => {
    vi.useFakeTimers();
    mockStreamWithReasoning.mockImplementationOnce(() => ({
      async *[Symbol.asyncIterator]() {
        for (let i = 0; i < 4; i++) {
          await new Promise((r) => setTimeout(r, 15_000));
          yield { type: 'reasoning', delta: `Schritt ${i}. ` };
        }
        yield { type: 'text', delta: 'Gut überlegte Antwort.' };
      },
    }));
    const sse = makeSse();
    const resultPromise = runStream(
      makeResolution({ ...MELIOUS_GEMMA, reasoningEffort: 'on' }),
      sse
    );
    await vi.advanceTimersByTimeAsync(70_000);
    expect(await resultPromise).toBe('Gut überlegte Antwort.');
    expect(mockStreamText).not.toHaveBeenCalled();
  });
});

const { GemmaChannelLoopError } = await import('../../../services/ai/gemmaChannelFilter.js');

describe('Gemma-Kanal-Loop vor dem ersten Token', () => {
  const SIBLING = { sibling: { provider: 'mistral', model: 'mistral-medium-2604' } };

  it('geht auf dem SDK-Pfad an die Geschwister-Lane', async () => {
    mockStreamText
      .mockReturnValueOnce(streamOf([{ type: 'error', error: new GemmaChannelLoopError() }]))
      .mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();
    expect(await runStream(makeResolution(SIBLING), sse)).toBe('vom Sibling');
    const fallback = sse.events.find((e) => e.event === 'fallback');
    expect((fallback?.data as { reason: string }).reason).toBe('upstream_error');
  });

  it('geht auf dem Denk-Strom an die Geschwister-Lane', async () => {
    mockStreamWithReasoning.mockImplementation(async function* () {
      yield* [];
      throw new GemmaChannelLoopError();
    });
    mockStreamText.mockReturnValueOnce(streamOf([{ type: 'text-delta', text: 'vom Sibling' }]));
    const sse = makeSse();
    const result = await runStream(
      makeResolution({
        provider: 'litellm',
        modelName: 'verdigado-pro',
        reasoningEffort: 'on',
        ...SIBLING,
      }),
      sse
    );
    expect(result).toBe('vom Sibling');
    expect(sse.events.some((e) => e.event === 'fallback')).toBe(true);
  });
});

describe('Degenerations-Guard auf den Single-Pass-Pfaden (#4444)', () => {
  // Dieselben Bausteine wie agenticLoop/degeneration.vitest.ts: eine gesunde
  // Antwort, dann Abschluss-Spam wie im Live-Fall vom 12.08.2026 bis weit über
  // die 8.000-Zeichen-Schwelle des Guards.
  const PROSE =
    'Die Grünen betonen, dass die aktuelle Preisentwicklung Studierende und Auszubildende besonders hart trifft. Viele müssen neben dem Studium arbeiten, was häufig zu Verzögerungen beim Abschluss oder sogar zum Abbruch führt. Da 83,4 % der Studierenden in Städten leben, liegen die Wohnkosten dort oft über der BAföG-Wohnkostenpauschale. Zudem reicht die Mindestausbildungsvergütung von 682 Euro oft nicht für ein WG-Zimmer aus. Die Bundesregierung stellt zwar Milliardenhilfen bereit, aber keine gezielte Unterstützung für junge Menschen.';
  const TERMINATORS = ['Fertig.** ---', 'Ende.** ---', 'Danke! 😊 ---', 'Abschluss.** ---'];
  const SPAM = Array.from({ length: 1200 }, (_, i) => TERMINATORS[(i * 3) % 4]).join(' ');
  const CHUNKS = `${PROSE}\n\n${SPAM}`.match(/[\s\S]{1,200}/g)!;

  /** Wirklich abwechslungsreiche Prosa — ein wiederholter Absatz ist selbst degeneriert. */
  function variedProse(chunk: number): string {
    const sentences = PROSE.split('. ');
    const s = sentences[chunk % sentences.length];
    return `Im Abschnitt ${chunk} zum Thema ${chunk * 7} heißt es: ${s} — beschlossen mit ${chunk * 3} Stimmen bei einem Budget von ${chunk * 11} Millionen Euro. `;
  }

  function expectCut(result: string | null, sse: SseWriterArg) {
    // Geschnitten genau am Spam-Beginn. Kein „unvollständig"-Hinweis: weg ist
    // nur Abschluss-Floskel, die Antwort davor ist vollständig (cutLostContent).
    expect(result).toBe(PROSE);
    const completion = sse.events.find((e) => e.event === 'completion');
    expect((completion?.data as { text: string }).text).toBe(PROSE);
    // Nur den Text tauschen — ein leeres `citations` löschte gestreamte Quellen.
    expect(completion?.data).not.toHaveProperty('citations');
  }

  it('kürzt auf dem SDK-Pfad und hört auf zu lesen', async () => {
    let pulled = 0;
    mockStreamText.mockReturnValue({
      stream: (async function* () {
        for (const text of CHUNKS) {
          pulled++;
          yield { type: 'text-delta', text };
        }
      })(),
    });
    const sse = makeSse();
    const result = await runStream(makeResolution(), sse);

    expectCut(result, sse);
    expect(pulled).toBeLessThan(CHUNKS.length);
    expect(
      (mockStreamText.mock.calls[0][0] as { abortSignal: AbortSignal }).abortSignal.aborted
    ).toBe(true);
  });

  it('kürzt auf dem Denk-Strom und bricht die Upstream-Anfrage ab', async () => {
    let pulled = 0;
    mockStreamWithReasoning.mockImplementation(async function* () {
      for (const delta of CHUNKS) {
        pulled++;
        yield { type: 'text', delta };
      }
    });
    const sse = makeSse();
    const result = await runStream(
      makeResolution({ provider: 'litellm', modelName: 'verdigado-pro', reasoningEffort: 'on' }),
      sse
    );

    expectCut(result, sse);
    expect(pulled).toBeLessThan(CHUNKS.length);
    // Der Generator allein bricht den Fetch nicht ab — das Signal muss es tun.
    expect(
      (mockStreamWithReasoning.mock.calls[0][0] as { signal: AbortSignal }).signal.aborted
    ).toBe(true);
  });

  it('lässt eine lange, gesunde Antwort unangetastet', async () => {
    const parts = Array.from({ length: 80 }, (_, i) => variedProse(i));
    mockStreamText.mockReturnValue(streamOf(parts.map((text) => ({ type: 'text-delta', text }))));
    const sse = makeSse();
    const long = parts.join('');
    expect(long.length).toBeGreaterThan(12_000);
    expect(await runStream(makeResolution(), sse)).toBe(long);
    expect(sse.events.some((e) => e.event === 'completion')).toBe(false);
  });
});
