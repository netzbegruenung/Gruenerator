import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMentionInstance } from '../lib/instanceState';
import { subscribeThreadListReload } from '../runtime/threadListReload';

import { requestFriendVisitNow, useFriendVisit } from './useFriendVisit';

import type { ReactNode } from 'react';

const visit = vi.fn();
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ friends: { visit } }),
  ApiError: class extends Error {},
}));

const answer = (status: 'posted' | 'none' | 'too_early') => ({ status: 200, body: { status } });
const settle = () => vi.advanceTimersByTimeAsync(0);
const mount = () => renderHook(() => useFriendVisit());
const becomeVisible = async () => {
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
};

// Jeder Test hat seinen eigenen Tag: die Merkzeile im Modul überlebt `clear()`.
let dayNumber = 1;
beforeEach(() => {
  vi.useFakeTimers();
  dayNumber += 2;
  vi.setSystemTime(new Date(Date.UTC(2027, 0, dayNumber, 8)));
  localStorage.clear();
  visit.mockReset().mockResolvedValue(answer('none'));
});
afterEach(() => vi.useRealTimers());

describe('useFriendVisit', () => {
  it('fragt nicht, wo es keine Friends gibt', async () => {
    setMentionInstance('greendesk');
    try {
      mount();
      await settle();
      expect(visit).not.toHaveBeenCalled();
    } finally {
      setMentionInstance('production');
    }
  });

  it('fragt am selben Tag nur einmal', async () => {
    const first = mount();
    await settle();
    await becomeVisible();
    first.unmount();
    mount();
    await settle();
    expect(visit).toHaveBeenCalledTimes(1);
  });

  it('hakt den Tag bei too_early nicht ab', async () => {
    visit.mockResolvedValue(answer('too_early'));
    const first = mount();
    await settle();
    first.unmount();
    mount();
    await settle();
    expect(visit).toHaveBeenCalledTimes(2);
  });

  it('hakt den Tag bei einem Fehler nicht ab', async () => {
    visit.mockRejectedValueOnce(new Error('offline'));
    mount();
    await settle();
    await becomeVisible();
    expect(visit).toHaveBeenCalledTimes(2);
  });

  it('fragt bei Rückkehr in den Tab an einem neuen Tag erneut', async () => {
    mount();
    await settle();
    vi.setSystemTime(new Date(Date.now() + 86_400_000));
    await becomeVisible();
    expect(visit).toHaveBeenCalledTimes(2);
  });

  it('lädt nach posted die Friends und die Chatliste neu', async () => {
    visit.mockResolvedValue(answer('posted'));
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const reload = vi.fn();
    const unsubscribe = subscribeThreadListReload(reload);
    renderHook(() => useFriendVisit(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await settle();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends'] });
    expect(reload).toHaveBeenCalled();
    unsubscribe();
    client.clear();
  });

  it('fragt auf Wunsch sofort erneut, auch während noch ein Besuch läuft', async () => {
    let finish: (value: unknown) => void = () => {};
    visit.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    mount();
    await settle();
    requestFriendVisitNow();
    expect(visit).toHaveBeenCalledTimes(1);
    finish(answer('none'));
    await settle();
    expect(visit).toHaveBeenCalledTimes(2);
  });
});
