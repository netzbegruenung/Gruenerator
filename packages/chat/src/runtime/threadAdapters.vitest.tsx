/**
 * Per-thread history through `unstable_useAdapters`.
 *
 * Drives the real hook through the real RemoteThreadList client (the path
 * `useRemoteThreadListRuntime` takes once the adapter has no
 * `unstable_Provider`) and checks the behavior that matters: opening a thread
 * loads THAT thread's messages, also after switching to another one. It does
 * not discriminate shim vs. plain React hooks — in this harness tap runs the
 * resource inside the host render, where both happen to work.
 */
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useRemoteThreadListRuntime,
  type AssistantRuntime,
  type ChatModelAdapter,
  type RemoteThreadListAdapter,
} from '@assistant-ui/react';
import { act, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';

import { useGrueneratorThreadAdapters } from './GrueneratorChatRuntime';

const MESSAGES: Record<string, string> = {
  'thread-a': 'Nachricht aus A',
  'thread-b': 'Nachricht aus B',
};

const adapter: RemoteThreadListAdapter = {
  unstable_useAdapters: useGrueneratorThreadAdapters,
  async list() {
    return {
      threads: Object.keys(MESSAGES).map((remoteId) => ({ remoteId, status: 'regular' as const })),
    };
  },
  async fetch(remoteId: string) {
    return { remoteId, status: 'regular' as const };
  },
  async initialize() {
    return { remoteId: 'minted-thread' };
  },
  async rename() {},
  async archive() {},
  async unarchive() {},
  async delete() {},
  async generateTitle() {
    throw new Error('generateTitle is not used by this test');
  },
};

const modelAdapter: ChatModelAdapter = {
  async *run() {
    yield { content: [{ type: 'text', text: 'Antwort' }] };
  },
};

function useTestThreadRuntime() {
  return useLocalRuntime(modelAdapter);
}

function mountRuntime() {
  const box: { current: AssistantRuntime | null } = { current: null };
  function Harness() {
    const runtime = useRemoteThreadListRuntime({ runtimeHook: useTestThreadRuntime, adapter });
    useEffect(() => {
      box.current = runtime;
    }, [runtime]);
    return (
      <AssistantRuntimeProvider runtime={runtime}>
        <div />
      </AssistantRuntimeProvider>
    );
  }
  render(<Harness />);
  if (!box.current) throw new Error('runtime not mounted');
  return box.current;
}

function mainThreadText(runtime: AssistantRuntime): string {
  return runtime.thread
    .getState()
    .messages.map((m) =>
      m.content.map((part: { type: string; text?: string }) => part.text ?? '').join('')
    )
    .join('');
}

describe('useGrueneratorThreadAdapters (unstable_useAdapters)', () => {
  afterEach(() => {
    useChatConfigStore.getState().configure();
    useAgentStore.getState().setThreadRouteError(false);
  });

  it('flags a history load that failed on the network and reloads it on retry', async () => {
    let online = false;
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        if (!online) throw new TypeError('Failed to fetch');
        const threadId = new URL(url, 'http://test').searchParams.get('threadId') ?? '';
        return new Response(
          JSON.stringify([{ id: `${threadId}-1`, role: 'user', content: MESSAGES[threadId] }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });
    await waitFor(() => expect(useAgentStore.getState().threadRouteError).toBe(true));
    expect(mainThreadText(runtime)).toBe('');

    online = true;
    act(() => useAgentStore.getState().retryThreadRoute());
    await waitFor(() => expect(mainThreadText(runtime)).toBe('Nachricht aus A'));
    expect(useAgentStore.getState().threadRouteError).toBe(false);
  });

  it('does not overwrite messages sent after a failed load when retrying', async () => {
    let online = false;
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        if (!online) throw new TypeError('Failed to fetch');
        const threadId = new URL(url, 'http://test').searchParams.get('threadId') ?? '';
        return new Response(
          JSON.stringify([{ id: `${threadId}-1`, role: 'user', content: MESSAGES[threadId] }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });
    await waitFor(() => expect(useAgentStore.getState().threadRouteError).toBe(true));

    await act(async () => {
      runtime.thread.append({ role: 'user', content: [{ type: 'text', text: 'Neu' }] });
    });
    await waitFor(() => expect(mainThreadText(runtime)).toContain('Neu'));

    online = true;
    act(() => useAgentStore.getState().retryThreadRoute());
    await new Promise((r) => setTimeout(r, 50));
    expect(mainThreadText(runtime)).toContain('Neu');
  });

  it('loads the opened thread’s own history, also after a switch', async () => {
    const requested: string[] = [];
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        const threadId = new URL(url, 'http://test').searchParams.get('threadId') ?? '';
        requested.push(threadId);
        return new Response(
          JSON.stringify([{ id: `${threadId}-1`, role: 'user', content: MESSAGES[threadId] }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));

    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });
    await waitFor(() => expect(mainThreadText(runtime)).toBe('Nachricht aus A'));

    await act(async () => {
      await runtime.threads.switchToThread('thread-b');
    });
    await waitFor(() => expect(mainThreadText(runtime)).toBe('Nachricht aus B'));

    expect(requested).toEqual(expect.arrayContaining(['thread-a', 'thread-b']));
  });

  it('re-attaches to the resumable stream of a turn still running at load (#5656)', async () => {
    const urls: string[] = [];
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        urls.push(url);
        if (url.includes('/streams/')) return new Response(null, { status: 204 });
        return new Response(
          JSON.stringify([
            { id: 'u1', role: 'user', content: 'Hallo' },
            {
              id: 'live-1',
              role: 'assistant',
              content: 'Teil',
              metadata: { interrupted: true, live: true },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });

    await waitFor(() => expect(urls.some((u) => u.includes('/streams/live-1'))).toBe(true));
  });

  it('re-attaches to a turn still running when the retry loads the history', async () => {
    let online = false;
    const urls: string[] = [];
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        if (!online) throw new TypeError('Failed to fetch');
        urls.push(url);
        if (url.includes('/streams/')) return new Response(null, { status: 204 });
        return new Response(
          JSON.stringify([
            { id: 'u1', role: 'user', content: 'Hallo' },
            {
              id: 'live-2',
              role: 'assistant',
              content: 'Teil',
              metadata: { interrupted: true, live: true },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });
    await waitFor(() => expect(useAgentStore.getState().threadRouteError).toBe(true));

    online = true;
    act(() => useAgentStore.getState().retryThreadRoute());

    await waitFor(() => expect(mainThreadText(runtime)).toContain('Hallo'));
    await waitFor(() => expect(urls.some((u) => u.includes('/streams/live-2'))).toBe(true));
  });

  it('shows the queued assistant message when the retried thread is still empty', async () => {
    let online = false;
    useChatConfigStore.getState().configure({
      fetch: async () => {
        if (!online) throw new TypeError('Failed to fetch');
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    const runtime = mountRuntime();
    await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
    await act(async () => {
      await runtime.threads.switchToThread('thread-a');
    });
    await waitFor(() => expect(useAgentStore.getState().threadRouteError).toBe(true));

    useAgentStore.getState().setPendingInitialAssistantMessage('Willkommen zurück');
    online = true;
    act(() => useAgentStore.getState().retryThreadRoute());

    await waitFor(() => expect(mainThreadText(runtime)).toBe('Willkommen zurück'));
    expect(useAgentStore.getState().pendingInitialAssistantMessage).toBeNull();
  });
});
