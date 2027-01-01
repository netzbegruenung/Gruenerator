/**
 * „Zuletzt" in the sidebar, for web and app: everything but the chats, which the
 * chat runtime holds. `mergeRecents` puts the two together.
 */
import { type RecentItem, type RecentKind } from '@gruenerator/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';

import { ApiError, getContractsClient } from '../api/index.js';

/** What the list is narrowed to; `all` is „Alles". */
export type RecentsFilter = 'all' | RecentKind;

/** The filter menu, in its order, with the line an empty list shows. */
export const RECENTS_FILTERS: ReadonlyArray<{ id: RecentsFilter; label: string; empty: string }> = [
  { id: 'all', label: 'Alles', empty: 'Noch nichts hier' },
  { id: 'chat', label: 'Chats', empty: 'Noch keine Chats' },
  { id: 'doc', label: 'Dokumente', empty: 'Noch keine Dokumente' },
  { id: 'sharepic', label: 'Sharepics', empty: 'Noch keine Sharepics' },
  { id: 'board', label: 'Boards', empty: 'Noch keine Boards' },
  { id: 'video', label: 'Videos', empty: 'Noch keine Videos' },
  { id: 'notebook', label: 'Notebooks', empty: 'Noch keine Notebooks' },
];

/** What a format icon is called for screen readers. */
export const RECENT_KIND_LABELS: Record<RecentKind, string> = {
  chat: 'Chat mit Sharepic',
  doc: 'Dokument',
  sharepic: 'Sharepic',
  board: 'Board',
  video: 'Video',
  notebook: 'Notebook',
};

/** Under `['content']`, which every trash and restore invalidates. */
export const RECENTS_QUERY_KEY = ['content', 'recents'] as const;

const STALE_MS = 10_000;

export function useRecents(filter: RecentsFilter, { enabled = true }: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: [...RECENTS_QUERY_KEY, filter],
    // The chats alone come from the runtime.
    enabled: enabled && filter !== 'chat',
    staleTime: STALE_MS,
    // The list says itself when it could not load.
    meta: { silent: true },
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const res = await getContractsClient().content.listRecents({
        query: {
          ...(filter !== 'all' && filter !== 'chat' ? { typ: filter } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Zuletzt nicht geladen');
      return res.body;
    },
    getNextPageParam: (page) => page.nextCursor,
    select: (data): { items: RecentItem[]; notebooksMissing: boolean } => ({
      items: data.pages.flatMap((page) => page.items),
      notebooksMissing: data.pages.some((page) => page.notebooksMissing),
    }),
  });
}
