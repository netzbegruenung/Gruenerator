/**
 * `reasoning_effort` auf dem Draht für Mistral Large 4. Bis @ai-sdk/mistral
 * 4.0.59 verwarf das SDK es für diese ID still; ein eigener fetch-Wrapper hat
 * das überbrückt. Gefahren durch die echten Provider-Instanzen mit gestubbtem
 * globalem fetch — geprüft wird der Body, nicht unser Options-Objekt.
 */

import { generateText, tool } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const ORIGINAL_ENV = { ...process.env };

async function loadProviders() {
  vi.resetModules();
  process.env.MISTRAL_API_KEY = 'test-key';
  return import('../providerInstances.js');
}

function captureRequests() {
  const requests: { body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      requests.push({
        body: JSON.parse(init.body as string) as Record<string, unknown>,
        headers: new Headers(init.headers),
      });
      return new Response(JSON.stringify(COMPLETION), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  return requests;
}

const COMPLETION = {
  id: 'x',
  object: 'chat.completion',
  created: 0,
  model: 'm',
  choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
};

const HIGH = { mistral: { reasoningEffort: 'high' as const } };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('reasoning_effort for Mistral chat models', () => {
  it('reaches the body for mistral-large-4', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-large-4'),
      prompt: 'hi',
      providerOptions: HIGH,
    });

    expect(requests[0]?.body.model).toBe('mistral-large-4');
    expect(requests[0]?.body.reasoning_effort).toBe('high');
  });

  it('reaches the body when a tool schema names a reasoning_effort parameter', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-large-4'),
      prompt: 'hi',
      providerOptions: HIGH,
      tools: {
        plan: tool({ inputSchema: z.object({ reasoning_effort: z.string() }) }),
      },
    });

    expect(requests[0]?.body.reasoning_effort).toBe('high');
  });

  // Large 4 denkt ohne `reasoning_effort` von selbst (live 14.10.2026, #4553):
  // „nicht gefragt" muss auf den Draht — als `low`, weil die Mistral-API `none`
  // für Large 4 seit 29.10.2026 mit HTTP 400 ablehnt (high/low/medium erlaubt).
  it('sends low for mistral-large-4 when the caller did not ask for it', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({ model: getMistralChatModel('mistral-large-4'), prompt: 'hi' });

    expect(requests[0]?.body.reasoning_effort).toBe('low');
  });

  it('turns an explicit none into low for mistral-large-4', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-large-4'),
      prompt: 'hi',
      reasoning: 'none',
    });

    expect(requests[0]?.body.reasoning_effort).toBe('low');
  });

  it('stays off for models that do not think by default', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({ model: getMistralChatModel('mistral-medium-2604'), prompt: 'hi' });

    expect(requests[0]?.body).not.toHaveProperty('reasoning_effort');
  });

  it('keeps other Mistral options next to it', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-medium-2604'),
      prompt: 'hi',
      providerOptions: { mistral: { reasoningEffort: 'high', promptCacheKey: 'abc' } },
    });

    expect(requests[0]?.body.reasoning_effort).toBe('high');
    expect(requests[0]?.body.prompt_cache_key).toBe('abc');
  });
});

// Mistral 5 lehnt jede Temperatur ausser 1.0 ab, ebenso top_p ≠ 1 und die
// beiden Penalties (live 18.12.2026: HTTP 400 „temperature is controlled by
// reasoning_effort for this model"). Ohne die Bereinigung fiel jeder Aufruf
// mit Sampling still auf die Ausweichkette.
describe('sampling for Mistral 5', () => {
  it.each(['mistral-5-nano', 'mistral-5-flash'])(
    'leaves sampling off the wire for %s',
    async (id) => {
      const { getMistralChatModel } = await loadProviders();
      const requests = captureRequests();

      await generateText({
        model: getMistralChatModel(id),
        prompt: 'hi',
        temperature: 0.3,
        topP: 0.9,
        presencePenalty: 0.2,
        frequencyPenalty: 0.2,
      });

      const body = requests[0]?.body ?? {};
      expect(body.model).toBe(id);
      expect(body).not.toHaveProperty('temperature');
      expect(body).not.toHaveProperty('top_p');
      expect(body).not.toHaveProperty('presence_penalty');
      expect(body).not.toHaveProperty('frequency_penalty');
      expect(body.reasoning_effort).toBe('low');
    }
  );

  it('keeps sampling for mistral-large-4', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-large-4'),
      prompt: 'hi',
      temperature: 0.3,
    });

    expect(requests[0]?.body.temperature).toBe(0.3);
  });
});

// Das SDK kennt Mistral 5 nicht und erlaubt für unbekannte IDs nur `none` und
// `high`: `low` und `medium` gingen als `high` auf den Draht. Die API nimmt
// `low`, `high` und `max` (live 18.12.2026, `medium` → 400).
describe('reasoning levels for Mistral 5', () => {
  it.each([
    ['mistral-5-nano', 'low', 'low'],
    ['mistral-5-nano', 'medium', 'low'],
    ['mistral-5-flash', 'medium', 'low'],
    ['mistral-5-nano', 'high', 'high'],
    ['mistral-5-flash', 'xhigh', 'max'],
  ] as const)('%s: %s goes out as %s', async (model, level, expected) => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({ model: getMistralChatModel(model), prompt: 'hi', reasoning: level });

    expect(requests[0]?.body.reasoning_effort).toBe(expected);
  });

  it('keeps an explicit provider option', async () => {
    const { getMistralChatModel } = await loadProviders();
    const requests = captureRequests();

    await generateText({
      model: getMistralChatModel('mistral-5-nano'),
      prompt: 'hi',
      reasoning: 'low',
      providerOptions: HIGH,
    });

    expect(requests[0]?.body.reasoning_effort).toBe('high');
  });
});
