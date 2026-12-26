import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { ApiError, getContractsClient } from '../api/index.js';

import {
  NOTIFICATION_LIST_SCOPES,
  NOTIFICATIONS_PAGE_SIZE,
  nextNotificationOffset,
  toNotificationPage,
  withNotificationRead,
  withoutNotification,
  withoutNotifications,
  type NotificationListScope,
  type NotificationPage,
  type NotificationPages,
} from './cache.js';

/** Prefix of every list and count query: invalidating it refreshes all of them. */
export const NOTIFICATIONS_QUERY_KEY = ['notifications'] as const;
const UNREAD_COUNT_KEY = [...NOTIFICATIONS_QUERY_KEY, 'unread-count'] as const;
const listKey = (scope: NotificationListScope) =>
  [...NOTIFICATIONS_QUERY_KEY, 'list', scope] as const;

const POLL_INTERVAL_MS = 60_000;

// Outside the hook: a stable `select` keeps `data` referentially stable.
const flattenPages = (data: InfiniteData<NotificationPage>) =>
  data.pages.flatMap((page) => page.rows);

export interface NotificationListOptions {
  scope: NotificationListScope;
  enabled?: boolean;
  staleTime?: number;
  /** Refresh every minute and whenever the window gets the focus. */
  live?: boolean;
}

/** The notifications of one scope as a flat list, paged by `fetchNextPage`. */
export function useNotificationList({
  scope,
  enabled = true,
  staleTime = 30_000,
  live = false,
}: NotificationListOptions) {
  return useInfiniteQuery({
    queryKey: listKey(scope),
    queryFn: async ({ pageParam }) => {
      const res = await getContractsClient().notifications.list({
        query: {
          limit: String(NOTIFICATIONS_PAGE_SIZE),
          offset: String(pageParam),
          ...(scope === 'unread' && { unread_only: 'true' }),
        },
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Failed to fetch notifications');
      return toNotificationPage(res.body);
    },
    initialPageParam: 0,
    getNextPageParam: (_last, pages) => nextNotificationOffset(pages),
    select: flattenPages,
    enabled,
    staleTime,
    refetchOnWindowFocus: live,
    refetchInterval: live ? POLL_INTERVAL_MS : false,
  });
}

/**
 * The unread count for a badge whose list is not loaded. All mounted badges
 * share one request; `poll` is per observer, so only the visible one sets it.
 */
export function useUnreadNotificationCount({ poll }: { poll: boolean }) {
  return useQuery({
    queryKey: UNREAD_COUNT_KEY,
    queryFn: async () => {
      const res = await getContractsClient().notifications.getUnreadCount();
      if (res.status !== 200) throw new ApiError(res.status, 'Failed to fetch unread count');
      return res.body.count;
    },
    staleTime: POLL_INTERVAL_MS / 2,
    refetchInterval: poll ? POLL_INTERVAL_MS : false,
    // A badge, not content: a failed poll keeps the last count and tries again
    // next interval.
    retry: false,
  });
}

type Snapshot = [NotificationListScope, NotificationPages | undefined][];

/** Changes every cached list at once and returns what they held before. */
async function patchLists(
  queryClient: QueryClient,
  patch: (data: NotificationPages, scope: NotificationListScope) => NotificationPages
): Promise<Snapshot> {
  await queryClient.cancelQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
  return NOTIFICATION_LIST_SCOPES.map((scope) => {
    const previous = queryClient.getQueryData<NotificationPages>(listKey(scope));
    if (previous) queryClient.setQueryData(listKey(scope), patch(previous, scope));
    return [scope, previous];
  });
}

/**
 * A change to the notifications: the lists show it at once, a refusal puts the
 * rows back, and in the end lists and count come from the server again.
 */
function useNotificationMutation<TVariables>(
  send: (variables: TVariables) => Promise<{ status: number }>,
  patch: (
    data: NotificationPages,
    variables: TVariables,
    scope: NotificationListScope
  ) => NotificationPages
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: NOTIFICATIONS_QUERY_KEY,
    mutationFn: async (variables: TVariables) => {
      const res = await send(variables);
      if (res.status !== 200) throw new ApiError(res.status, 'Failed to update notifications');
    },
    onMutate: (variables) =>
      patchLists(queryClient, (data, scope) => patch(data, variables, scope)),
    onError: (_error, _variables, snapshot) => {
      for (const [scope, previous] of snapshot ?? []) {
        if (previous) queryClient.setQueryData(listKey(scope), previous);
      }
    },
    onSettled: () => {
      // While another change is under way the server still lists its row; only
      // the last one refetches, or that row would flash back.
      if (queryClient.isMutating({ mutationKey: NOTIFICATIONS_QUERY_KEY }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    },
  });
}

// `body: {}` is required by the contract: without it Express 5 sees no body and
// ts-rest answers 400.
export function useMarkNotificationRead() {
  return useNotificationMutation(
    (id: string) => getContractsClient().notifications.markAsRead({ params: { id }, body: {} }),
    withNotificationRead
  );
}

export function useDismissNotification() {
  return useNotificationMutation(
    (id: string) => getContractsClient().notifications.dismiss({ params: { id }, body: {} }),
    withoutNotification
  );
}

export function useDismissAllNotifications() {
  return useNotificationMutation<void>(
    () => getContractsClient().notifications.dismissAll({ body: {} }),
    withoutNotifications
  );
}
