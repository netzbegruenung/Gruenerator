/**
 * Ausweich ohne API-Schlüssel (`RouteOptions.substituteMissingKey`).
 *
 * Bis 12/2026 lebte das nur in einer eigenen Fabrik der Chat-Tür. Seit es eine
 * Fabrik gibt, ist es eine Option: die Chat-Tür setzt sie, die Fassade nicht.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { LanguageModel } from 'ai';

const configured = new Set<string>();
const calls: string[] = [];

function fakeModel(label: string): LanguageModel {
  calls.push(label);
  return {
    specificationVersion: 'v3',
    provider: label.split('/')[0],
    modelId: label,
    doGenerate: async () => ({ content: [], warnings: [] }),
    doStream: async () => ({ stream: new ReadableStream({ start: (c) => c.close() }) }),
  } as unknown as LanguageModel;
}

vi.mock('../providerInstances.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    isProviderConfigured: (p: string) => configured.has(p),
    getMeliousProvider: () => ({ chat: (m: string) => fakeModel(`melious/${m}`) }),
    getCortecsProvider: () => ({ chat: (m: string) => fakeModel(`cortecs/${m}`) }),
    getMistralChatModel: (m: string) => fakeModel(`mistral/${m}`),
  };
});

beforeEach(() => {
  configured.clear();
  calls.length = 0;
});

describe('substituteMissingKey', () => {
  it('sends Melious Gemma to Cortecs Gemma without a Melious key', async () => {
    configured.add('cortecs');
    const { getModel } = await import('../providers.js');
    getModel('melious', 'gemma-4-31b:balanced', { substituteMissingKey: true });
    expect(calls).toEqual(['cortecs/gemma-4-31b-it']);
  });

  it('sends Cortecs Gemma to Melious Gemma without a Cortecs key', async () => {
    configured.add('melious');
    const { getModel } = await import('../providers.js');
    getModel('cortecs', 'gemma-4-31b-it', { substituteMissingKey: true });
    expect(calls).toEqual(['melious/gemma-4-31b:balanced']);
  });

  it('sends every Melious Gemma flavor to Cortecs Gemma', async () => {
    configured.add('cortecs');
    const { getModel } = await import('../providers.js');
    getModel('melious', 'gemma-4-31b:eco', { substituteMissingKey: true });
    getModel('melious', 'gemma-4-31b:speed', { substituteMissingKey: true });
    expect(calls).toEqual(['cortecs/gemma-4-31b-it', 'cortecs/gemma-4-31b-it']);
  });

  // #6724: never to Mistral under a Melious model name Mistral does not serve.
  it('fails a non-Gemma Melious model on the call when the Melious key is missing', async () => {
    configured.add('mistral');
    configured.add('cortecs');
    const { getModel } = await import('../providers.js');
    const model = getModel('melious', 'deepseek-v4.1-flash', { substituteMissingKey: true });
    expect(calls).toEqual([]);
    expect(model).toMatchObject({ provider: 'melious', modelId: 'deepseek-v4.1-flash' });
    await expect(
      (model as unknown as { doGenerate: () => Promise<unknown> }).doGenerate()
    ).rejects.toThrow('MELIOUS_API_KEY not set');
  });

  // Review #6723: the Melious default is configurable; a non-Gemma default is not Gemma.
  it('does not treat a non-Gemma MELIOUS_DEFAULT_MODEL as Gemma', async () => {
    configured.add('cortecs');
    vi.resetModules();
    vi.stubEnv('MELIOUS_DEFAULT_MODEL', 'deepseek-v4.1-flash');
    try {
      const { getModel } = await import('../providers.js');
      const model = getModel('melious', 'deepseek-v4.1-flash', { substituteMissingKey: true });
      expect(calls).toEqual([]);
      expect(model).toMatchObject({ provider: 'melious', modelId: 'deepseek-v4.1-flash' });
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('does not send Melious Gemma to Mistral when Cortecs is missing too', async () => {
    configured.add('mistral');
    const { getModel } = await import('../providers.js');
    const model = getModel('melious', 'gemma-4-31b:balanced', { substituteMissingKey: true });
    expect(calls).toEqual([]);
    expect(model).toMatchObject({ provider: 'melious', modelId: 'gemma-4-31b:balanced' });
  });

  it('leaves a configured provider alone', async () => {
    configured.add('melious');
    const { getModel } = await import('../providers.js');
    getModel('melious', 'gemma-4-31b:speed', { substituteMissingKey: true });
    expect(calls).toEqual(['melious/gemma-4-31b:speed']);
  });

  it('does not substitute without the option (worker path)', async () => {
    configured.add('cortecs');
    const { getModel } = await import('../providers.js');
    getModel('melious', 'gemma-4-31b:balanced');
    expect(calls).toEqual(['melious/gemma-4-31b:balanced']);
  });

  it('is what the chat door does', async () => {
    configured.add('cortecs');
    const { getModel } = await import('../../../routes/chat/agents/providers.js');
    getModel('melious', 'gemma-4-31b:balanced');
    expect(calls).toEqual(['cortecs/gemma-4-31b-it']);
  });
});
