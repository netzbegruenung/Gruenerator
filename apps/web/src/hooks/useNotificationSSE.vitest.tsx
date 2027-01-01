import { markMemoryUpdated, requestSavedThreadReload } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNotificationSSE } from './useNotificationSSE';

import type { ReactNode } from 'react';

vi.mock('@gruenerator/chat', () => ({
  markMemoryUpdated: vi.fn(),
  requestSavedThreadReload: vi.fn(),
  requestThreadListReload: vi.fn(),
}));
vi.mock('../stores/authStore', () => ({
  useAuthStore: (select: (s: object) => unknown) =>
    select({ user: { id: 'u1' }, hasServerConfirmed: true }),
}));
vi.mock('../utils/platform', () => ({ isDesktopApp: () => false }));

const listeners = new Map<string, (event: unknown) => void>();
class FakeEventSource {
  onerror: (() => void) | null = null;
  addEventListener(name: string, listener: (event: unknown) => void) {
    listeners.set(name, listener);
  }
  close() {}
}

describe('useNotificationSSE', () => {
  beforeEach(() => vi.stubGlobal('EventSource', FakeEventSource));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['daily_briefing', 'assistenz'],
    ['friend_message', 'social'],
  ])('lädt den offenen Friend-Chat bei %s neu', (type, friendId) => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    renderHook(() => useNotificationSSE(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    listeners.get('notification')!({
      data: JSON.stringify({
        type,
        action_url: '/chat/friend-abc123',
        metadata: { threadId: `thread-${friendId}`, friendId },
      }),
    });

    expect(requestSavedThreadReload).toHaveBeenCalledWith(`thread-${friendId}`);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends'] });
  });

  it('meldet eine Gedächtnis-Änderung an die Antwort, ohne Benachrichtigung', () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const onNotification = vi.fn();
    renderHook(() => useNotificationSSE(onNotification), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    listeners.get('memory_updated')!({
      data: JSON.stringify({ signal: 'memory_updated', messageId: 'm1' }),
    });

    expect(markMemoryUpdated).toHaveBeenCalledWith('m1');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['memories'] });
    expect(onNotification).not.toHaveBeenCalled();
  });
});
