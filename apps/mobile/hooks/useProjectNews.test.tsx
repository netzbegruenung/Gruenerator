/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires,
   and only a `@jest/globals` require that already precedes them survives. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { type GroupFeedItem, type ProjectTab } from '@gruenerator/shared/groups';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';

import { useProjectNews } from './useProjectNews';

import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));

const markGroupSeen = jest.fn(async () => ({
  status: 200,
  body: { last_seen_at: '2026-12-08T12:00:00Z' },
}));
(getContractsClient as jest.Mock).mockReturnValue({ groups: { markGroupSeen } });

const item = (id: string, kind: string, sharedAt: string): GroupFeedItem =>
  ({
    key: `x:${id}`,
    id,
    contentType: 'documents',
    kind,
    title: `Titel ${id}`,
    sharedById: 'u2',
    sharedAt,
  }) as unknown as GroupFeedItem;

const items = [item('a', 'post', '2026-12-08T09:00:00Z'), item('b', 'doc', '2026-12-08T10:00:00Z')];

const base = {
  groupId: 'g1',
  isMember: true,
  lastSeenAt: '2026-12-07T00:00:00Z' as string | null,
  items,
  currentUserId: 'me',
  activeTab: 'uebersicht' as ProjectTab,
};

describe('useProjectNews', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    markGroupSeen.mockClear();
  });

  it('without a stored last_seen_at nothing is new, but leaving still marks the project seen', async () => {
    const { result, unmount } = await renderHook((props: typeof base) => useProjectNews(props), {
      wrapper,
      initialProps: { ...base, lastSeenAt: null },
    });
    expect(result.current.news.latest).toEqual([]);
    expect(result.current.dots).toEqual({});
    expect(markGroupSeen).not.toHaveBeenCalled();
    await unmount();
    expect(markGroupSeen).toHaveBeenCalledTimes(1);
  });

  it('only leaving the shell marks as seen, not a tab change or new items', async () => {
    const { result, rerender, unmount } = await renderHook(
      (props: typeof base) => useProjectNews(props),
      { wrapper, initialProps: base }
    );
    expect(result.current.news.latest).toHaveLength(2);
    expect(result.current.dots).toEqual({ austausch: 1, office: 1 });
    await rerender({
      ...base,
      activeTab: 'austausch',
      items: [...items, item('c', 'post', '2026-12-08T11:00:00Z')],
    });
    expect(markGroupSeen).not.toHaveBeenCalled();
    // The visit's `since` is fixed: the new post counts, the visited tab loses its dot.
    expect(result.current.news.posts).toHaveLength(2);
    expect(result.current.dots.austausch).toBeUndefined();
    await unmount();
    expect(markGroupSeen).toHaveBeenCalledTimes(1);
  });

  it('markAllRead hides the dots and the card', async () => {
    const { result } = await renderHook((props: typeof base) => useProjectNews(props), {
      wrapper,
      initialProps: base,
    });
    expect(result.current.allRead).toBe(false);
    await act(async () => result.current.markAllRead());
    expect(result.current.allRead).toBe(true);
    expect(result.current.dots).toEqual({});
    expect(markGroupSeen).toHaveBeenCalledTimes(1);
  });
});
