import {
  TIER_VARIANTS,
  type TierWithVariants,
  laneNeverThinks,
  tierVariantLaneId,
} from '@gruenerator/core/models';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isReasoningStreamModel, streamWithReasoning } from '../openAiReasoningStream.js';

describe('isReasoningStreamModel', () => {
  it('returns false for the retired regolo provider (F0 name, no reasoning stream)', () => {
    expect(isReasoningStreamModel('regolo', 'gemma4-31b')).toBe(false);
  });

  /**
   * Seit dem 29.08.2026 denkt auf `litellm` NICHTS mehr — der Host bedient kein
   * Ziel, `getModel` biegt den Namen vorher auf Cortecs um
   * (services/ai/litellmRetired.ts). Der Wächter steht hier trotzdem: käme der
   * Zweig zurück, ohne dass die Stilllegung aufgehoben wird, ginge ein Denk-
   * Strom an einen Host, der die Anfrage gar nicht bekommt.
   */
  it.each(['verdigado-think', 'verdigado-pro', 'gemma'])(
    'returns false for the retired litellm alias %s',
    (model) => {
      expect(isReasoningStreamModel('litellm', model)).toBe(false);
    }
  );

  /**
   * Der Cortecs-Zweig ist der Grund, warum die Gemma-Antwortlane den Host
   * wechseln konnte, ohne das Denken zu verlieren. Ohne ihn wäre
   * `reasoning: 'low'` auf 14 Intents ein stiller No-Op geworden — der Wächter
   * in routes/chat/agents/autoPolicy.vitest.ts hat genau das abgefangen.
   */
  it('returns true for gemma-4-31b-it on cortecs (der Denk-Hebel dort ist enable_thinking)', () => {
    expect(isReasoningStreamModel('cortecs', 'gemma-4-31b-it')).toBe(true);
  });

  it('returns false for the old `gemma4-31b` spelling of the same weights asked on cortecs', () => {
    // Dieselben Gewichte, andere Kennung. Ein Treffer hier hiesse, dass der
    // Denk-Strom eine Modell-ID an einen Host schickt, der sie nicht führt.
    expect(isReasoningStreamModel('cortecs', 'gemma4-31b')).toBe(false);
  });

  // Melious' Gemma ist der Ausweich der Antwortlane. Ohne diesen Zweig liefe ein
  // Denk-Zug nach dem Ausweich über das SDK, wo meliousThinkingFetch `none`
  // setzt — das Denken wäre still weg.
  it('covers every tier model that may think and has no Mistral switch', () => {
    for (const [tier, variants] of Object.entries(TIER_VARIANTS)) {
      for (const { id, provider, model } of variants) {
        const lane = tierVariantLaneId(tier as TierWithVariants, id);
        if (provider === 'mistral' || laneNeverThinks(lane)) continue;
        expect(isReasoningStreamModel(provider, model), `${lane} → ${model}`).toBe(true);
      }
    }
  });

  it('returns true for gemma-4-31b:balanced on melious', () => {
    expect(isReasoningStreamModel('melious', 'gemma-4-31b:balanced')).toBe(true);
    expect(isReasoningStreamModel('melious', 'deepseek-v4.1-flash')).toBe(true);
  });

  it('returns false for gpt-oss-120b asked on litellm', () => {
    expect(isReasoningStreamModel('litellm', 'gpt-oss-120b')).toBe(false);
  });
});

describe.skipIf(!process.env.MELIOUS_API_KEY)('streamWithReasoning — live integration', () => {
  it('throws ReasoningStreamUnavailableError on unknown model', async () => {
    const run = async (): Promise<void> => {
      for await (const _chunk of streamWithReasoning({
        provider: 'melious',
        model: 'this-model-does-not-exist',
        messages: [{ role: 'user', content: 'x' }],
        maxTokens: 10,
        temperature: 0,
      })) {
        void _chunk;
      }
    };
    // „unavailable", nicht „failed": das ist der Wortlaut von
    // ReasoningStreamUnavailableError — *unavailable* heisst „nichts ist beim
    // Nutzer angekommen, ein anderer Host darf es nochmal versuchen", ein Abriss
    // MITTEN im Strom ist ein schlichter Error und darf NICHT wiederholt werden.
    await expect(run()).rejects.toThrow(/melious reasoning stream unavailable/);
  }, 15_000);
});

describe('streamWithReasoning — Melious-Flavor nach Grösse', () => {
  const ORIGINAL_ENV = { ...process.env };

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  async function sentModel(chars: number): Promise<unknown> {
    vi.resetModules();
    process.env.MELIOUS_API_KEY = 'mel-key';
    const { streamWithReasoning: stream } = await import('../openAiReasoningStream.js');
    let body: Record<string, unknown> = {};
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response('data: [DONE]\n', { status: 200 });
    });
    for await (const _chunk of stream({
      provider: 'melious',
      model: 'gemma-4-31b:balanced',
      messages: [{ role: 'user', content: 'x'.repeat(chars) }],
      maxTokens: 2_000,
      temperature: 0,
    })) {
      void _chunk;
    }
    return body.model;
  }

  it('bleibt bei einem kurzen Denk-Zug auf :balanced', async () => {
    expect(await sentModel(1_000)).toBe('gemma-4-31b:balanced');
  });

  it('bleibt auch bei einem grossen Denk-Zug auf :balanced', async () => {
    expect(await sentModel(400_000)).toBe('gemma-4-31b:balanced');
  });
});

describe('streamWithReasoning — Fehlerarten und Delta-Formen', () => {
  const ORIGINAL_ENV = { ...process.env };

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  async function load() {
    vi.resetModules();
    process.env.MELIOUS_API_KEY = 'mel-key';
    return import('../openAiReasoningStream.js');
  }

  function streamOf(stream: AsyncGenerator<{ type: string; delta: string }>) {
    return async () => {
      const chunks: Array<{ type: string; delta: string }> = [];
      for await (const chunk of stream) chunks.push(chunk);
      return chunks;
    };
  }

  const PARAMS = {
    provider: 'melious',
    model: 'gemma-4-31b:balanced',
    messages: [{ role: 'user' as const, content: 'hi' }],
    temperature: 0,
  };

  it('wirft ReasoningStreamUnavailableError, wenn der Upstream nie geantwortet hat', async () => {
    const { streamWithReasoning, ReasoningStreamUnavailableError } = await load();
    vi.stubGlobal('fetch', async () => new Response('upstream down', { status: 503 }));

    // Der eigene Typ lässt streamForResolution „nie bedient" von „mitten im
    // Strom gestorben" unterscheiden — nur Ersteres darf wiederholt werden.
    await expect(streamOf(streamWithReasoning(PARAMS))()).rejects.toBeInstanceOf(
      ReasoningStreamUnavailableError
    );
    await expect(streamOf(streamWithReasoning(PARAMS))()).rejects.toMatchObject({ status: 503 });
  });

  it('tarnt einen Abriss mitten im Strom nicht als wiederholbar', async () => {
    const { streamWithReasoning, ReasoningStreamUnavailableError } = await load();
    // Chunk und Fehler in GETRENNTEN pulls: `controller.error()` verwirft, was
    // noch in der Schlange liegt — sonst prüfte der Test einen Strom, der nie
    // etwas geliefert hat.
    let pulls = 0;
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              if (pulls++ === 0) {
                controller.enqueue(
                  new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hal"}}]}\n')
                );
                return;
              }
              controller.error(new Error('connection reset'));
            },
          }),
          { status: 200 }
        )
    );

    const chunks: string[] = [];
    const consume = async () => {
      for await (const chunk of streamWithReasoning(PARAMS)) chunks.push(chunk.delta);
    };

    await expect(consume()).rejects.not.toBeInstanceOf(ReasoningStreamUnavailableError);
    expect(chunks).toEqual(['Hal']);
  });

  it.each([
    ['ohne finish_reason und ohne [DONE]', '', true],
    ['mit finish_reason', 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n', false],
    ['mit [DONE]', 'data: [DONE]\n', false],
    ['mit [DONE] ohne Zeilenende', 'data: [DONE]', false],
    ['mitten in einer Zeile', 'data: {"choices":[{"delta":{"con', true],
  ])('meldet, ob der Strom abriss: %s', async (_name, ending, interrupted) => {
    const { streamWithReasoning } = await load();
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(`data: {"choices":[{"delta":{"content":"Hal"}}]}\n${ending}`, { status: 200 })
    );
    const stream = streamWithReasoning(PARAMS);
    let next = await stream.next();
    while (!next.done) next = await stream.next();
    expect(next.value).toEqual({ interrupted });
  });

  it('liest Denken aus delta.reasoning_content und delta.reasoning', async () => {
    const { streamWithReasoning } = await load();
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n' +
            'data: {"choices":[{"delta":{"reasoning_content":"Okay"}}]}\n' +
            'data: {"choices":[{"delta":{"reasoning":", der"}}]}\n' +
            'data: {"choices":[{"delta":{"content":"120 km"}}]}\n' +
            'data: [DONE]\n',
          { status: 200 }
        )
    );

    expect(await streamOf(streamWithReasoning(PARAMS))()).toEqual([
      { type: 'reasoning', delta: 'Okay' },
      { type: 'reasoning', delta: ', der' },
      { type: 'text', delta: '120 km' },
    ]);
  });

  it('entfernt Gemmas Kanal-Marker aus dem Antworttext', async () => {
    const { streamWithReasoning } = await load();
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          'data: {"choices":[{"delta":{"content":"<|channel>thought\\n<chan"}}]}\n' +
            'data: {"choices":[{"delta":{"content":"nel|>Werde "}}]}\n' +
            'data: {"choices":[{"delta":{"content":"Mitglied!"}}]}\n' +
            'data: [DONE]\n',
          { status: 200 }
        )
    );

    const chunks = await streamOf(streamWithReasoning(PARAMS))();
    expect(chunks.map((c) => c.delta).join('')).toBe('Werde Mitglied!');
  });

  // Live 03.11.2026, 08:48 UTC: Mistral returned empty, the chat fell back to
  // Gemma with reasoning on — this stream — and the whole call showed verbatim.
  it('schneidet einen Werkzeugaufruf als Text heraus und zeigt sein langes Argument', async () => {
    const { streamWithReasoning } = await load();
    const antrag = `Antrag an den Rat der Stadt Meckenheim\n\n${'Die Verwaltung wird beauftragt. '.repeat(8)}`;
    const call = `<|tool_call>call:gruenerator:draft_structured{dokumenttyp:"antrag",inhalt:${JSON.stringify(antrag)}}<tool_call|>`;
    const sse = ['Hier ist die Fassung:', ...call.match(/.{1,40}/gs)!]
      .map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n`)
      .join('');
    vi.stubGlobal('fetch', async () => new Response(`${sse}data: [DONE]\n`, { status: 200 }));

    const chunks = await streamOf(streamWithReasoning(PARAMS))();
    const text = chunks.map((c) => c.delta).join('');
    expect(text).toBe(`Hier ist die Fassung:\n\n${antrag}`);
    expect(text).not.toContain('tool_call');
  });
});

/**
 * Der rohe Strom geht an `withUsageTracking` vorbei. Für Melious bucht er die
 * Tokens deshalb selbst — aus dem Usage-Chunk, den `include_usage` anhängt.
 * Ohne das tauchte die Lane „Panda" weder im Nutzungs-Tab noch in der
 * Cache-Quote auf.
 */
describe('streamWithReasoning — Melious bucht Tokens samt Cache-Anteil', () => {
  const ORIGINAL_ENV = { ...process.env };

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
    vi.doUnmock('../../usage/UsageTrackingService.js');
  });

  it('fordert include_usage an und verbucht prompt, completion und cached_tokens', async () => {
    vi.resetModules();
    process.env.MELIOUS_API_KEY = 'mel-key';
    const recordTokenUsage = vi.fn();
    vi.doMock('../../usage/UsageTrackingService.js', () => ({ recordTokenUsage }));
    const { streamWithReasoning: stream } = await import('../openAiReasoningStream.js');

    let body: Record<string, unknown> = {};
    const sse = [
      `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'hm' } }] })}`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: '391' } }] })}`,
      `data: ${JSON.stringify({
        choices: [],
        usage: {
          prompt_tokens: 11635,
          completion_tokens: 18,
          prompt_tokens_details: { cached_tokens: 11520 },
        },
      })}`,
      'data: [DONE]',
      '',
    ].join('\n');
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(sse, { status: 200 });
    });

    const chunks: string[] = [];
    for await (const chunk of stream({
      provider: 'melious',
      model: 'deepseek-v4.1-flash',
      messages: [{ role: 'user', content: '17*23?' }],
      temperature: 0,
    })) {
      chunks.push(`${chunk.type}:${chunk.delta}`);
    }

    expect(chunks).toEqual(['reasoning:hm', 'text:391']);
    expect(body.stream_options).toEqual({ include_usage: true });
    expect(body.model).toBe('deepseek-v4.1-flash');
    expect(recordTokenUsage).toHaveBeenCalledWith({
      provider: 'melious',
      model: 'deepseek-v4.1-flash',
      inputTokens: 11635,
      outputTokens: 18,
      cachedInputTokens: 11520,
    });
  });

  /**
   * #5108: Cortecs verbuchte auf diesem Pfad keinen Token, weil nur Melious
   * `include_usage` anforderte. Gebucht wird der Upstream aus
   * `x-cortecs-provider`, wie auf dem SDK-Pfad — eine `cortecs`-Zeile bekäme in
   * energyFootprint.ts keine CO₂-Zahl.
   */
  it('fordert für Cortecs include_usage an und bucht den Upstream, nicht den Router', async () => {
    vi.resetModules();
    process.env.CORTECS_API_KEY = 'cor-key';
    const recordTokenUsage = vi.fn();
    const recordImpact = vi.fn();
    vi.doMock('../../usage/UsageTrackingService.js', () => ({ recordTokenUsage, recordImpact }));
    const { streamWithReasoning: stream } = await import('../openAiReasoningStream.js');

    let body: Record<string, unknown> = {};
    const sse = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: '391' } }] })}`,
      `data: ${JSON.stringify({
        choices: [],
        usage: { prompt_tokens: 28, completion_tokens: 182 },
      })}`,
      'data: [DONE]',
      '',
    ].join('\n');
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(sse, { status: 200, headers: { 'x-cortecs-provider': 'berget' } });
    });

    for await (const _chunk of stream({
      provider: 'cortecs',
      model: 'gemma-4-31b-it',
      messages: [{ role: 'user', content: '17*23?' }],
      temperature: 0,
    })) {
      // Strom leeren.
    }

    expect(body.stream_options).toEqual({ include_usage: true });
    expect(recordTokenUsage).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'berget', model: 'gemma-4-31b-it', inputTokens: 28 })
    );
    expect(recordImpact).not.toHaveBeenCalled();
  });

  /**
   * Seit Melious der Gemma-Primär ist (28.10.2026), läuft der Chat mit Denken
   * über diesen Strom. Melious meldet seine Messung im letzten Chunk; die
   * gemeldeten Werte gehen als gemessen in die Nutzung, nicht der Koeffizient.
   * Form des Chunks: Live-Probe vom 28.10.2026.
   */
  it('verbucht Melious’ gemeldetes environment_impact als Messung', async () => {
    vi.resetModules();
    process.env.MELIOUS_API_KEY = 'mel-key';
    const recordTokenUsage = vi.fn();
    const recordImpact = vi.fn();
    vi.doMock('../../usage/UsageTrackingService.js', () => ({ recordTokenUsage, recordImpact }));
    const { streamWithReasoning: stream } = await import('../openAiReasoningStream.js');

    const sse = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hallo' } }] })}`,
      `data: ${JSON.stringify({
        choices: [],
        usage: { prompt_tokens: 17, completion_tokens: 9 },
        environment_impact: {
          energy_kwh: 0.0025,
          carbon_g_co2: 1.5,
          provider_id: 'infercom',
          location: 'DE',
        },
      })}`,
      'data: [DONE]',
      '',
    ].join('\n');
    vi.stubGlobal('fetch', async () => new Response(sse, { status: 200 }));

    for await (const _chunk of stream({
      provider: 'melious',
      model: 'gemma-4-31b:balanced',
      messages: [{ role: 'user', content: 'Sag hallo.' }],
      temperature: 0,
    })) {
      // Strom leeren.
    }

    // Gebucht unter dem Upstream aus `provider_id`, Messung und Tokens gleich.
    expect(recordImpact).toHaveBeenCalledWith({
      provider: 'infercom',
      model: 'gemma-4-31b:balanced',
      energyWms: 0.0025 * 3_600_000_000,
      emissionsUg: 1.5 * 1_000_000,
      inputTokens: 17,
      outputTokens: 9,
    });
    expect(recordTokenUsage).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'infercom', inputTokens: 17, outputTokens: 9 })
    );
  });
});

describe('streamWithReasoning — thinking switch on the wire', () => {
  const ORIGINAL_ENV = { ...process.env };
  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  it.each([
    ['melious', 'deepseek-v4.1-flash', false, { reasoning_effort: 'medium' }],
    ['melious', 'deepseek-v4.1-flash', true, { reasoning_effort: 'high' }],
    ['cortecs', 'inkling-2-small', false, { reasoning_effort: 'medium' }],
    ['cortecs', 'inkling-2-small', true, { reasoning_effort: 'high' }],
    ['cortecs', 'gemma-4-31b-it', false, { chat_template_kwargs: { enable_thinking: true } }],
  ])('%s/%s, max=%s', async (provider, model, maxReasoning, expected) => {
    vi.resetModules();
    process.env.MELIOUS_API_KEY = 'test-key';
    process.env.CORTECS_API_KEY = 'test-key';
    const { streamWithReasoning: freshStream } = await import('../openAiReasoningStream.js');
    const fetchMock = vi.fn(
      async (_url: string, _init: RequestInit) => new Response('data: [DONE]\n')
    );
    vi.stubGlobal('fetch', fetchMock);
    const stream = freshStream({
      provider,
      model,
      messages: [{ role: 'user', content: 'x' }],
      temperature: 0,
      maxReasoning,
    });
    for await (const _ of stream) void _;
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1].body)) as Record<string, unknown>;
    expect({
      ...(body.reasoning_effort != null && { reasoning_effort: body.reasoning_effort }),
      ...(body.chat_template_kwargs != null && { chat_template_kwargs: body.chat_template_kwargs }),
    }).toEqual(expected);
  });
});
