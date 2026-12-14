import {
  type CanvasFormatId,
  type MediathekFilter,
  type MediathekItem,
} from '@gruenerator/contracts';
import { getContractsClient, getGlobalApiClient } from '@gruenerator/shared/api';
import { mediaApi, removeOfficeEntry, renameOfficeEntry } from '@gruenerator/shared/media-library';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

/** Web's key: a restore from the Papierkorb invalidates `['content']` for every kind. */
export const MEDIATHEK_QUERY_KEY = ['content', 'mediathek'] as const;

const PAGE_SIZE = 30;

/** What „Umbenennen" works on: a design or a document, sheet, deck or board. */
export type RenamableItem = Extract<MediathekItem, { kind: 'canvas' | 'office' }>;

/**
 * „Deine Inhalte" of the Workplace: the one list web's Workplace reads
 * (`GET /api/content/mediathek?office=1`), with its type and format filters,
 * plus the card actions. Same endpoints as web's `useMediathek`.
 */
export function useMediathek(filters: {
  typ: MediathekFilter;
  search: string;
  format: CanvasFormatId | null;
}) {
  const queryClient = useQueryClient();
  const { typ, search, format } = filters;
  const query = useInfiniteQuery({
    queryKey: [...MEDIATHEK_QUERY_KEY, typ, search, 'newest', format],
    queryFn: async ({ pageParam }) => {
      const res = await getContractsClient().content.listMediathek({
        query: {
          typ,
          sort: 'newest',
          // Documents and boards too; older app builds never send this.
          office: '1',
          limit: String(PAGE_SIZE),
          offset: String(pageParam),
          ...(search ? { search } : {}),
          ...(format ? { format } : {}),
        },
      });
      if (res.status !== 200) throw new Error('Deine Inhalte konnten nicht geladen werden.');
      return res.body;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.limit : undefined),
    // A new search or filter keeps the last result on screen until the next one lands.
    placeholderData: keepPreviousData,
  });

  const items = useMemo<MediathekItem[]>(
    () => (query.data?.pages ?? []).flatMap((page) => page.items),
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
    async (item: MediathekItem): Promise<boolean> => {
      try {
        if (item.kind === 'media') {
          if (!(await mediaApi.deleteMedia(item.id)).success) return false;
        } else if (item.kind === 'canvas') {
          const res = await getContractsClient().canvas.remove({ params: { id: item.id } });
          if (res.status !== 200) return false;
        } else if (item.kind === 'office') {
          if ((await removeOfficeEntry(item)) !== 200) return false;
        } else if (item.kind === 'videoProject') {
          const res = await getContractsClient().videoProjects.delete({ params: { id: item.id } });
          if (res.status !== 200) return false;
        } else {
          // A Reel: its endpoint comes with the row, as on web. The client's base already ends in /api.
          await getGlobalApiClient().delete(item.deleteEndpoint.replace(/^\/api/, ''));
        }
      } catch {
        return false;
      }
      refreshAll();
      return true;
    },
    [refreshAll]
  );

  /** A copy of the design next to the original; true when that worked. */
  const duplicate = useCallback(
    async (id: string): Promise<boolean> => {
      const res = await getContractsClient().canvas.clone({ params: { id }, body: {} });
      if (res.status === 201) refreshAll();
      return res.status === 201;
    },
    [refreshAll]
  );

  const rename = useCallback(
    async (item: RenamableItem, title: string): Promise<boolean> => {
      const status =
        item.kind === 'office'
          ? await renameOfficeEntry(item, title)
          : (await getContractsClient().canvas.update({ params: { id: item.id }, body: { title } }))
              .status;
      if (status === 200) refreshAll();
      return status === 200;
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
