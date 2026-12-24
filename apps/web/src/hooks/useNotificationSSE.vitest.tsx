import { requestSavedThreadReload } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNotificationSSE } from './useNotificationSSE';

import type { ReactNode } from 'react';

vi.mock('@gruenerator/chat', () => ({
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

  it('lädt den offenen Chat beim neuen Briefing neu', () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    renderHook(() => useNotificationSSE(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    listeners.get('notification')!({
      data: JSON.stringify({
        type: 'daily_briefing',
        action_url: '/chat/groala-abc123',
        metadata: { threadId: 'thread-uuid', friendId: 'assistenz' },
      }),
    });

    expect(requestSavedThreadReload).toHaveBeenCalledWith('thread-uuid');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends'] });
  });
});
