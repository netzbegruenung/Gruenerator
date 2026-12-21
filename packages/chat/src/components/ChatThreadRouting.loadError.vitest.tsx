/**
 * Ein Link auf einen Chat, dessen Abruf an einem Netz- oder Serverfehler
 * scheitert, ist nicht gelöscht. Früher schickte das Routing die Person dann
 * wie bei einem gelöschten Chat zurück auf /chat; die URL war weg. Jetzt
 * bleibt sie stehen, ein Banner bietet „Erneut versuchen“ an, und kommt der
 * Browser wieder online, versucht es das Routing von selbst.
 */
import { useAui, type AssistantClient } from '@assistant-ui/react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GrueneratorChatRuntimeProvider } from '../runtime/GrueneratorChatRuntime';
import { useChatConfigStore } from '../stores/chatConfigStore';
import { useAgentStore } from '../stores/chatStore';

import { ChatThreadRouting } from './ChatThreadRouting';
import { ThreadLoadErrorBanner } from './thread/ThreadLoadErrorBanner';

vi.mock('../hooks/useChatCollaboration', () => ({
  useChatCollaboration: () => ({
    provider: null,
    typingUsers: [],
    setTyping: () => {},
    broadcastNewMessage: () => {},
  }),
}));

// Je Test ein eigener Thread: die Slug-Caches des Adapters leben im Modul.
function threadOf(id: string, slugSuffix: string) {
  return {
    id,
    title: 'Alter Chat',
    slugSuffix,
    agentId: 'gruenerator-universal',
    threadType: 'chat',
    status: 'regular',
    lastMessage: 'x',
    accessType: 'owner',
    updatedAt: new Date(Date.now() - 86_400_000 * 90).toISOString(),
  };
}

/** Antwortet auf den Slug-Abruf `failures`-mal mit 503, danach normal. */
function makeFetch(oldThread: ReturnType<typeof threadOf>, failures: { slug: number }) {
  const OLD_SLUG = oldThread.slugSuffix;
  const OLD_ID = oldThread.id;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  return async (url: string) => {
    if (url.startsWith('/api/chat-service/threads?')) {
      const q = new URLSearchParams(url.split('?')[1]);
      if (q.get('slugSuffix') === OLD_SLUG) {
        if (failures.slug > 0) {
          failures.slug -= 1;
          return json({ error: 'unavailable' }, 503);
        }
        return json([oldThread]);
      }
      if (q.get('threadId') === OLD_ID) return json([oldThread]);
      return json([]);
    }
    if (url.startsWith('/api/chat-service/messages')) return json([]);
    if (url.includes('/tabular-files')) return json({ files: [] });
    if (url.includes('/summarize')) {
      return json({ compactionState: { summary: null }, messageCount: 0, needsCompaction: false });
    }
    return json({});
  };
}

const auiBox: { current: AssistantClient | null } = { current: null };
const navBox: { current: ((path: string) => void) | null } = { current: null };

function AuiExpose() {
  const aui = useAui();
  useEffect(() => {
    auiBox.current = aui;
  }, [aui]);
  return null;
}

function Host({ slug, onGone }: { slug: string; onGone: () => void }) {
  const [path, setPath] = useState(`/chat/alter-chat-${slug}`);
  const threadSlug = path.startsWith('/chat/') ? path.slice('/chat/'.length) : null;
  const toThread = useCallback((slug: string) => setPath(`/chat/${slug}`), []);
  navBox.current = setPath;
  return (
    <GrueneratorChatRuntimeProvider userId="u1" activePath={path} onNavigate={setPath}>
      <AuiExpose />
      <ChatThreadRouting
        threadSlug={threadSlug}
        onNavigateToThread={toThread}
        onThreadGone={onGone}
        onLeaveThread={() => {}}
        onOpenNotebookThread={setPath}
      />
      <ThreadLoadErrorBanner />
    </GrueneratorChatRuntimeProvider>
  );
}

function mainRemoteId() {
  const state = auiBox.current?.threads().getState();
  return state?.threadItems.find((t) => t.id === state.mainThreadId)?.remoteId ?? null;
}

afterEach(() => {
  useAgentStore.setState({ threadRouteError: false });
});

describe('ChatThreadRouting — a deep link that fails to load', () => {
  it('keeps the URL and offers a retry when the lookup fails with 503', async () => {
    const thread = threadOf('5d1c3a7e-2b44-4c8f-9a51-7f0c2e6b9d10', 'kQ7mZp');
    useChatConfigStore
      .getState()
      .configure({ fetch: makeFetch(thread, { slug: 1 }), onUnauthorized: () => {} });
    const onGone = vi.fn();
    const user = userEvent.setup();

    render(<Host slug={thread.slugSuffix} onGone={onGone} />);

    expect(await screen.findByText('Chat konnte nicht geladen werden')).toBeInTheDocument();
    expect(onGone).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));

    await waitFor(() => expect(mainRemoteId()).toBe(thread.id));
    expect(screen.queryByText('Chat konnte nicht geladen werden')).toBeNull();
    expect(onGone).not.toHaveBeenCalled();
  });

  it('retries on its own when the browser comes back online', async () => {
    const thread = threadOf('8e2f4b6a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', 'Wn4tRx');
    useChatConfigStore
      .getState()
      .configure({ fetch: makeFetch(thread, { slug: 1 }), onUnauthorized: () => {} });
    const onGone = vi.fn();

    render(<Host slug={thread.slugSuffix} onGone={onGone} />);
    await screen.findByText('Chat konnte nicht geladen werden');

    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => expect(mainRemoteId()).toBe(thread.id));
    expect(onGone).not.toHaveBeenCalled();
  });

  it('keeps the banner when the history retry fails again', async () => {
    const thread = threadOf('3b7d9f1e-5a2c-4d6e-8f0a-1b2c3d4e5f60', 'Hq8vLs');
    const base = makeFetch(thread, { slug: 0 });
    let historyFailures = 2;
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        if (url.startsWith('/api/chat-service/messages')) {
          if (historyFailures > 0) {
            historyFailures -= 1;
            throw new TypeError('Failed to fetch');
          }
          return new Response(JSON.stringify([{ id: 'm1', role: 'user', content: 'Hallo' }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return base(url);
      },
      onUnauthorized: () => {},
    });
    const user = userEvent.setup();

    render(<Host slug={thread.slugSuffix} onGone={() => {}} />);
    await screen.findByText('Chat konnte nicht geladen werden');

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(historyFailures).toBe(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText('Chat konnte nicht geladen werden')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(auiBox.current?.thread().getState().messages.length).toBe(1));
    expect(screen.queryByText('Chat konnte nicht geladen werden')).toBeNull();
  });

  it('keeps the banner when the URL of the open thread is rewritten', async () => {
    const thread = threadOf('6a8c0e2f-4b6d-4f8a-9c1e-3d5f7a9b1c2e', 'Zr5uPn');
    const base = makeFetch(thread, { slug: 0 });
    useChatConfigStore.getState().configure({
      fetch: async (url: string) => {
        if (url.startsWith('/api/chat-service/messages')) throw new TypeError('Failed to fetch');
        return base(url);
      },
      onUnauthorized: () => {},
    });

    render(<Host slug={thread.slugSuffix} onGone={() => {}} />);
    await screen.findByText('Chat konnte nicht geladen werden');
    await waitFor(() => expect(mainRemoteId()).toBe(thread.id));

    // A new title rewrites the slug; the suffix, and so the thread, stay the same.
    act(() => navBox.current?.(`/chat/neuer-titel-${thread.slugSuffix}`));
    await new Promise((r) => setTimeout(r, 50));

    expect(mainRemoteId()).toBe(thread.id);
    expect(screen.getByText('Chat konnte nicht geladen werden')).toBeInTheDocument();
  });
});
