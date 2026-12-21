import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';

import { EditorAssistantProvider, useEditorAssistant } from './EditorAssistantProvider';

import type { EditorAssistantState, EditorSurfaceAdapter, EditorToolConfig } from './types';

// #6662: the provider rendered its children in a different tree while the
// thread id was loading than once it was known, so React remounted the whole
// editor below it when the lookup resolved.

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function makeAdapter(targetId: string, resolveThreadId: () => Promise<string>) {
  const registerEditHandler = vi.fn(() => () => {});
  const adapter: EditorSurfaceAdapter = {
    surface: 'docs',
    agentId: 'gruenerator-docs-editor',
    targetId,
    threadQueryKey: ['editor-thread', targetId],
    resolveThreadId,
    getRequestContext: () => ({}),
    // The provider only passes these through to requests; no run starts here.
    getTools: () => ({
      enabledTools: {} as EditorToolConfig['enabledTools'],
      customEnabledTools: {},
    }),
    registerEditHandler,
    collaboration: false,
    attachments: false,
  };
  return { adapter, registerEditHandler };
}

const mounts = { count: 0 };
const seen: EditorAssistantState[] = [];

function lastReady() {
  const ready = seen.filter((s) => s.status === 'ready');
  return ready[ready.length - 1] ?? null;
}

function Editor() {
  const state = useEditorAssistant();
  seen.push(state);
  // Local UI state the editor would lose on a remount (selection, typed text).
  const [instance] = useState(() => Math.random());
  useEffect(() => {
    mounts.count += 1;
  }, []);
  return (
    <div data-testid="editor" data-instance={instance}>
      {state.status === 'ready' ? state.threadId : state.status}
    </div>
  );
}

function renderProvider(adapter: EditorSurfaceAdapter, client: QueryClient) {
  const tree = (a: EditorSurfaceAdapter) => (
    <QueryClientProvider client={client}>
      <EditorAssistantProvider adapter={a} userId="user-1" userName="Anna" aiEditEnabled>
        <Editor />
      </EditorAssistantProvider>
    </QueryClientProvider>
  );
  const view = render(tree(adapter));
  return { ...view, rerenderWith: (a: EditorSurfaceAdapter) => view.rerender(tree(a)) };
}

describe('EditorAssistantProvider tree stability', () => {
  let client: QueryClient;

  beforeEach(() => {
    mounts.count = 0;
    seen.length = 0;
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useChatConfigStore.setState({
      contextProviders: new Map(),
      fetch: vi.fn(async () => new Response('[]', { status: 200 })) as never,
    });
  });

  afterEach(() => {
    cleanup();
    client.clear();
  });

  it('keeps the editor mounted when the thread id resolves', async () => {
    const lookup = deferred<string>();
    const { adapter, registerEditHandler } = makeAdapter('doc-1', () => lookup.promise);
    renderProvider(adapter, client);

    expect(screen.getByTestId('editor').textContent).toBe('loading');
    const instanceBefore = screen.getByTestId('editor').dataset.instance;
    expect(registerEditHandler).not.toHaveBeenCalled();

    await act(async () => {
      lookup.resolve('thread-1');
      await lookup.promise;
    });

    await waitFor(() => expect(screen.getByTestId('editor').textContent).toBe('thread-1'));
    expect(screen.getByTestId('editor').dataset.instance).toBe(instanceBefore);
    expect(mounts.count).toBe(1);
    expect(registerEditHandler).toHaveBeenCalledWith(
      expect.objectContaining({ threadId: 'thread-1' })
    );
    expect(useChatConfigStore.getState().contextProviders.has('thread-1')).toBe(true);
  });

  it('keeps the editor mounted when the lookup fails', async () => {
    const lookup = deferred<string>();
    const { adapter } = makeAdapter('doc-1', () =>
      lookup.promise.then(() => {
        throw new Error('kaputt');
      })
    );
    renderProvider(adapter, client);
    const instanceBefore = screen.getByTestId('editor').dataset.instance;

    await act(async () => {
      lookup.resolve('ignored');
      await lookup.promise.catch(() => {});
    });
    await waitFor(() => expect(screen.getByTestId('editor').textContent).toBe('error'));
    expect(screen.getByTestId('editor').dataset.instance).toBe(instanceBefore);
    expect(mounts.count).toBe(1);
  });

  it('starts a fresh runtime when a different thread replaces the resolved one', async () => {
    const { adapter: first } = makeAdapter('doc-1', async () => 'thread-1');
    const view = renderProvider(first, client);
    await waitFor(() => expect(screen.getByTestId('editor').textContent).toBe('thread-1'));
    const firstReady = lastReady();

    const { adapter: second } = makeAdapter('doc-2', async () => 'thread-2');
    view.rerenderWith(second);
    await waitFor(() => expect(screen.getByTestId('editor').textContent).toBe('thread-2'));

    const secondReady = lastReady();
    expect(firstReady?.status === 'ready' && firstReady.threadId).toBe('thread-1');
    expect(secondReady?.status === 'ready' && secondReady.threadId).toBe('thread-2');
    if (firstReady?.status !== 'ready' || secondReady?.status !== 'ready') {
      throw new Error('expected two ready states');
    }
    expect(secondReady.runtime).not.toBe(firstReady.runtime);
    expect(useChatConfigStore.getState().contextProviders.has('thread-1')).toBe(false);
    expect(useChatConfigStore.getState().contextProviders.has('thread-2')).toBe(true);
  });
});
