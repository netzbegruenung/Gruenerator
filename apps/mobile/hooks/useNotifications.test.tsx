/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import {
  useDismissAllNotifications,
  useDismissNotification,
  useMarkNotificationRead,
  useNotificationList,
} from '@gruenerator/shared/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';

import { useUnreadCount } from './useNotifications';

import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({
  getContractsClient: jest.fn(),
  ApiError: class ApiError extends Error {},
}));
jest.mock('expo-router', () => ({ useIsFocused: jest.fn() }));

const mockFocused = useIsFocused as jest.MockedFunction<typeof useIsFocused>;
const getUnreadCount = jest.fn(async () => ({ status: 200, body: { count: 7 } }));
const row = {
  id: 'n1',
  type: 'daily_briefing',
  title: 'Dein Tag',
  body: null,
  metadata: {},
  action_url: null,
  group_key: 'daily-briefing-2026-11-19',
  is_read: false,
  read_at: null,
  created_at: '2026-11-19T06:00:00.000Z',
};
const list = jest.fn(async (_args: unknown) => ({ status: 200, body: [row] }));
const markAsRead = jest.fn(async (_args: unknown) => ({ status: 200, body: { success: true } }));
const dismissAll = jest.fn(async (_args: unknown) => ({ status: 200, body: { success: true } }));
const dismiss = jest.fn(async (_args: unknown) => ({ status: 200, body: { success: true } }));
(getContractsClient as jest.Mock).mockReturnValue({
  notifications: { getUnreadCount, list, markAsRead, dismiss, dismissAll },
});

/**
 * Every screen header mounts a profile menu, and each one asks for the badge
 * count. Before it shared a query, each mount fetched on its own and kept its
 * own 60 s timer alive — frozen screens included — so a deep stack polled once
 * per screen. These pin down: one request per mount wave, and polling only from
 * the focused screen.
 */
describe('useUnreadCount', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    // No gc timer: one left pending after unmount keeps jest from exiting.
    client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    getUnreadCount.mockClear();
  });

  afterEach(() => {
    client.clear();
    jest.useRealTimers();
  });

  it('shares one request between all mounted headers', async () => {
    mockFocused.mockReturnValue(true);
    const a = await renderHook(() => useUnreadCount(), { wrapper });
    const b = await renderHook(() => useUnreadCount(), { wrapper });

    await waitFor(() => expect(a.result.current).toBe(7));
    expect(b.result.current).toBe(7);
    expect(getUnreadCount).toHaveBeenCalledTimes(1);
  });

  it('polls only from the focused screen', async () => {
    jest.useFakeTimers();
    mockFocused.mockReturnValue(false);
    await renderHook(() => useUnreadCount(), { wrapper });
    await renderHook(() => useUnreadCount(), { wrapper });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(getUnreadCount).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(3 * 60_000);
    });
    expect(getUnreadCount).toHaveBeenCalledTimes(1);

    // The count is stale by now, so the focused screen's mount refreshes it —
    // and from then on it, alone, keeps polling.
    mockFocused.mockReturnValue(true);
    await renderHook(() => useUnreadCount(), { wrapper });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(getUnreadCount).toHaveBeenCalledTimes(2);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(getUnreadCount).toHaveBeenCalledTimes(3);
  });
});

/** The app's list keeps read rows (`all`), the web's drops them (`unread`). */
function useAll(scope: 'all' | 'unread' = 'all') {
  return {
    list: useNotificationList({ scope }),
    count: useUnreadCount(),
    markRead: useMarkNotificationRead(),
    dismiss: useDismissNotification(),
    dismissAll: useDismissAllNotifications(),
  };
}

/**
 * The contract declares `body: z.object({})` on these mutations. Raw axios calls
 * without a body reached Express 5 as `req.body === undefined`, ts-rest answered
 * 400, and the app swallowed it: "entfernen" reloaded the list (the row came
 * back).
 */
describe('shared notification mutations', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  // What the server holds: a refetch after a change must agree with the change.
  let rows: (typeof row)[];

  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } },
    });
    jest.clearAllMocks();
    mockFocused.mockReturnValue(true);
    rows = [row];
    list.mockImplementation(async () => ({ status: 200, body: rows }));
  });

  afterEach(() => client.clear());

  async function mount(scope?: 'all' | 'unread') {
    const { result } = await renderHook(() => useAll(scope), { wrapper });
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(1));
    return result;
  }

  it('dismisses with a body and refreshes list and badge', async () => {
    const result = await mount();
    rows = [];
    await act(() => result.current.dismiss.mutateAsync('n1'));

    expect(dismiss).toHaveBeenCalledWith({ params: { id: 'n1' }, body: {} });
    await waitFor(() => expect(result.current.list.data).toHaveLength(0));
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(2));
  });

  it('removes the row before the server answers and puts it back on a refusal', async () => {
    const result = await mount();
    let refuse!: () => void;
    dismiss.mockReturnValueOnce(
      new Promise((resolve) => {
        refuse = () => resolve({ status: 400, body: { success: false } });
      })
    );
    await act(async () => result.current.dismiss.mutate('n1'));
    await waitFor(() => expect(result.current.list.data).toHaveLength(0));

    await act(async () => refuse());
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
  });

  it('keeps a read row in the full list, marked as read', async () => {
    const result = await mount();
    rows = [{ ...row, is_read: true }];
    await act(() => result.current.markRead.mutateAsync('n1'));

    expect(markAsRead).toHaveBeenCalledWith({ params: { id: 'n1' }, body: {} });
    await waitFor(() => expect(result.current.list.data?.[0]?.is_read).toBe(true));
  });

  it('asks for unread rows only in the unread scope', async () => {
    await mount('unread');
    expect(list).toHaveBeenCalledWith({
      query: { limit: '20', offset: '0', unread_only: 'true' },
    });
  });

  // "Alle erledigt" like the web: marking all as read only tinted the rows, so
  // the list looked unchanged after the tap.
  it('clears the list with "Alle erledigt"', async () => {
    const result = await mount();
    rows = [];
    await act(() => result.current.dismissAll.mutateAsync());

    expect(dismissAll).toHaveBeenCalledWith({ body: {} });
    await waitFor(() => expect(result.current.list.data).toHaveLength(0));
  });
});
