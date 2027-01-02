import { type MediathekItem } from '@gruenerator/contracts';
import {
  deleteMediathekItem,
  duplicateMediathekItem,
  fetchMediathekPage,
  MEDIATHEK_QUERY_KEY,
  mediathekQueryKey,
  renameMediathekItem,
  type EditableMediathekItem,
} from '@gruenerator/shared/media-library';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

/** Web's key: a restore from the Papierkorb invalidates `['content']` for every kind. */
export { MEDIATHEK_QUERY_KEY };

const PAGE_SIZE = 30;

/** What „Umbenennen" works on: a design or a document, sheet, deck or board. */
export type RenamableItem = Extract<MediathekItem, { kind: 'canvas' | 'office' }>;

/**
 * „Deine Inhalte" of the Workplace: the one list web's Workplace reads
 * (`GET /api/content/mediathek?office=1`), unfiltered but searchable, plus the
 * card actions. The calls are web's too (`@gruenerator/shared/media-library`).
 */
export function useMediathek(search: string) {
  const queryClient = useQueryClient();
  const q = { typ: 'all' as const, search, sort: 'newest' as const, format: null };
  const query = useInfiniteQuery({
    queryKey: mediathekQueryKey(q),
    queryFn: ({ pageParam }) => fetchMediathekPage(q, pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.limit : undefined),
    // A new search keeps the last result on screen until the next one lands.
    placeholderData: keepPreviousData,
  });

  const items = useMemo<EditableMediathekItem[]>(
    // Without `sites: true` the server sends none; the app lists websites in its own screen.
    () =>
      (query.data?.pages ?? []).flatMap((page) =>
        page.items.filter((item) => item.kind !== 'site')
      ),
    [query.data]
  );

  /** Every list that shows these items: the Mediathek, Arbeiten's sections, „Zuletzt". */
  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['content'] });
    void queryClient.invalidateQueries({ queryKey: ['studio'] });
    void queryClient.invalidateQueries({ queryKey: ['recent-activity'] });
  }, [queryClient]);

  /** Moves the item to the Papierkorb; true when that worked. */
  const remove = useCallback(
    async (item: EditableMediathekItem): Promise<boolean> => {
      const ok = await deleteMediathekItem(item);
      if (ok) refreshAll();
      return ok;
    },
    [refreshAll]
  );

  /** A copy of the design next to the original; true when that worked. */
  const duplicate = useCallback(
    async (item: Extract<MediathekItem, { kind: 'canvas' }>): Promise<boolean> => {
      const ok = await duplicateMediathekItem(item);
      if (ok) refreshAll();
      return ok;
    },
    [refreshAll]
  );

  const rename = useCallback(
    async (item: RenamableItem, title: string): Promise<boolean> => {
      const ok = await renameMediathekItem(item, title);
      if (ok) refreshAll();
      return ok;
    },
    [refreshAll]
  );

  return {
    items,
    hasMore: query.hasNextPage,
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    isError: query.isError,
    loadMore: () => void query.fetchNextPage(),
    refetch: () => query.refetch(),
    remove,
    duplicate,
    rename,
  };
}

/** `onScroll` of a page that shows all of „Deine Inhalte": the next page comes before the end does. */
export function useLoadOnScroll(search: string) {
  const { hasMore, isFetchingNextPage, loadMore } = useMediathek(search);
  return ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    const left = contentSize.height - contentOffset.y - layoutMeasurement.height;
    if (left < layoutMeasurement.height && hasMore && !isFetchingNextPage) loadMore();
  };
}
