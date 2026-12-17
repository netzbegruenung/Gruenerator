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
