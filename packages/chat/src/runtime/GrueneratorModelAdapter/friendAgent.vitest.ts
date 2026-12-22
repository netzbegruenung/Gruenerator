/**
 * A friend's thread answers as its friend even when the client has no agent
 * selected. The message has to carry that before the server's first event,
 * because the waiting icon reads it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';

import { createGrueneratorModelAdapter } from './index';

import type { GrueneratorAdapterConfig } from './types';
import type { ChatModelRunOptions, ChatModelRunResult } from '@assistant-ui/react';

const h = vi.hoisted(() => ({ threadAgentId: null as string | null }));

vi.mock('../clientTools', () => ({
  getClientToolExecutor: () => null,
  getAvailableClientTools: () => [],
}));
vi.mock('../GrueneratorThreadListAdapter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../GrueneratorThreadListAdapter')>()),
  getThreadAgentId: () => h.threadAgentId,
}));

const config: GrueneratorAdapterConfig = {
  agentId: null,
  modelId: 'mistral-medium-2604',
  enabledTools: {} as GrueneratorAdapterConfig['enabledTools'],
  threadId: 'e4d1c0aa-0000-4000-8000-000000005006',
};
const options = {
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Was lief gut?' }] }],
  abortSignal: new AbortController().signal,
} as unknown as ChatModelRunOptions;

const fetchMock = vi.fn(
  async () => new Response('event: done\ndata: {"citations":[]}\n\n', { status: 200 })
);

const run = () =>
  createGrueneratorModelAdapter(() => config, {}).run(options) as AsyncGenerator<
    ChatModelRunResult,
    void
  >;

describe('agent of a friend thread', () => {
  beforeEach(() => {
    fetchMock.mockClear();
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });
  });

  it('names the friend before the request goes out and keeps it to the end', async () => {
    h.threadAgentId = 'gruenerator-friend-social';
    const stream = run();
    const first = await stream.next();
    expect(first.value?.metadata?.custom?.agentId).toBe('gruenerator-friend-social');
    expect(fetchMock).not.toHaveBeenCalled();

    let last: ChatModelRunResult | undefined;
    for await (const result of stream) last = result;
    expect(last?.metadata?.custom?.agentId).toBe('gruenerator-friend-social');
  });

  it('adds nothing in any other thread', async () => {
    h.threadAgentId = 'gruenerator-universal';
    for await (const result of run()) {
      expect(result.metadata?.custom?.agentId).toBeUndefined();
    }
  });
});
