/**
 * „Bereich markieren“ rides on the next request only: cleared once the server
 * accepted it (response.ok), kept when the send failed so the chip stays.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';

import { createGrueneratorModelAdapter } from './index';

import type { GrueneratorAdapterConfig } from './types';
import type {
  ChatModelAdapter,
  ChatModelRunOptions,
  ChatModelRunResult,
} from '@assistant-ui/react';

vi.mock('../clientTools', () => ({
  getClientToolExecutor: () => null,
  getAvailableClientTools: () => [],
}));

const config: GrueneratorAdapterConfig = {
  agentId: null,
  modelId: 'mistral-medium-2604',
  enabledTools: {} as GrueneratorAdapterConfig['enabledTools'],
  threadId: 'e4d1c0aa-0000-4000-8000-000000005006',
};
const region = { page: 1, x: 0.1, y: 0.1, w: 0.4, h: 0.4 };

const options = {
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Mach das größer' }] }],
  abortSignal: new AbortController().signal,
} as unknown as ChatModelRunOptions;

async function drain(adapter: ChatModelAdapter): Promise<void> {
  const stream = adapter.run(options) as AsyncGenerator<ChatModelRunResult, void>;
  for await (const _ of stream) {
    // side effects only
  }
}

describe('markedRegion on send', () => {
  beforeEach(() => {
    useSharepicLiveStore.setState({
      activeVariant: {
        variantId: 'v1',
        canvasId: 'c1',
        canvasType: 'zitat-pure',
        initialProps: {},
      },
      markedRegion: region,
    });
  });

  it('sends the region and clears it after an ok response', async () => {
    const bodies: Array<{ currentSharepic?: { region?: unknown } }> = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response('event: done\ndata: {"citations":[]}\n\n', { status: 200 });
    });
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });

    await drain(createGrueneratorModelAdapter(() => config, {}));

    expect(bodies[0]?.currentSharepic?.region).toEqual(region);
    expect(useSharepicLiveStore.getState().markedRegion).toBeNull();
  });

  it('keeps the region when the response is not ok', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 500 }));
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });

    await drain(createGrueneratorModelAdapter(() => config, {}));

    expect(useSharepicLiveStore.getState().markedRegion).toEqual(region);
  });
});
