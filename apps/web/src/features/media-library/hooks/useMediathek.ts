import {
  type CanvasFormatId,
  type MediathekFilter,
  type MediathekItem,
  type MediathekMediaItem,
  type TrashKind,
} from '@gruenerator/contracts';
import {
  deleteMediathekItem,
  duplicateMediathekItem,
  fetchMediathekPage,
  mediaApi,
  MEDIATHEK_QUERY_KEY,
  mediathekQueryKey,
  renameMediathekItem,
  type EditableMediathekItem,
  type MediaImageMetadata,
  type MediaItem,
  type MediaUpdateParams,
  type SortOrder,
  type UploadSource,
} from '@gruenerator/shared/media-library';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { invalidateAfterTrashChange } from '../../trash/invalidateAfterTrashChange';

export { MEDIATHEK_QUERY_KEY };

const PAGE_SIZE = 50;

const TRASH_KIND = {
  media: 'shared_media',
  canvas: 'collaborative_document',
  video: 'subtitler_project',
  videoProject: 'collaborative_document',
  office: 'collaborative_document',
} as const satisfies Record<EditableMediathekItem['kind'], TrashKind>;

/** The card and dialog components speak `MediaItem`; the wire is a little wider. */
export function toMediaItem({
  kind: _kind,
  duration,
  imageType,
  imageMetadata,
  uploadSource,
  ...rest
}: MediathekMediaItem): MediaItem {
  return {
    ...rest,
    ...(duration != null ? { duration } : {}),
    ...(imageType != null ? { imageType } : {}),
    // Boundary: free JSON from the row, read by the cards as these known keys.
    ...(imageMetadata ? { imageMetadata: imageMetadata as MediaImageMetadata } : {}),
    // Boundary: a TEXT column, validated against UPLOAD_SOURCES on every write.
    uploadSource: uploadSource as UploadSource,
  };
}

export type MediathekEntry =
  { kind: 'media'; id: string; item: MediaItem } | Exclude<MediathekItem, { kind: 'media' }>;

/** Everything but websites: their card acts through the Sites API. */
export type EditableEntry = Exclude<MediathekEntry, { kind: 'site' }>;

/** A design, Reel or Video-Editor project: its card opens an editor. */
export type LinkedEntry = Exclude<EditableEntry, { kind: 'media' | 'office' }>;

/** A document, sheet, office presentation or board of the Workplace. */
export type { OfficeEntry } from '@gruenerator/shared/media-library';

export function useMediathek(filters: {
  typ: MediathekFilter;
  search: string;
  sort: SortOrder;
  /** Narrows to the designs of one format. */
  format?: CanvasFormatId | null;
}) {
  const format = filters.format ?? null;
  const queryClient = useQueryClient();
  const q = { typ: filters.typ, search: filters.search, sort: filters.sort, format, sites: true };
  const query = useInfiniteQuery({
    queryKey: mediathekQueryKey(q),
    queryFn: ({ pageParam }) => fetchMediathekPage(q, pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.limit : undefined),
    // A new search or filter keeps the last result until the next one lands.
    placeholderData: keepPreviousData,
  });

  const entries = useMemo<MediathekEntry[]>(
    () =>
      (query.data?.pages ?? []).flatMap((page) =>
        page.items.map((item) =>
          item.kind === 'media' ? { kind: 'media', id: item.id, item: toMediaItem(item) } : item
        )
      ),
    [query.data]
  );

  const refresh = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: MEDIATHEK_QUERY_KEY }),
    [queryClient]
  );

  /** Moves the entry to the Papierkorb; true when that worked. */
  const remove = useCallback(
    async (entry: EditableEntry): Promise<boolean> => {
      if (!(await deleteMediathekItem(entry))) return false;
      // Every list of that kind, not just this one: the Studio strips and
      // „Zuletzt" show the same item. `['content']` covers the Mediathek itself.
      invalidateAfterTrashChange(queryClient, TRASH_KIND[entry.kind]);
      return true;
    },
    [queryClient]
  );

  const update = useCallback(
    async (id: string, updates: MediaUpdateParams): Promise<boolean> => {
      const ok = (await mediaApi.updateMedia(id, updates)).success;
      if (ok) refresh();
      return ok;
    },
    [refresh]
  );

  /** A copy of a design, Reel or Video-Editor project next to the original; true when that worked. */
  const duplicate = useCallback(
    async (entry: LinkedEntry): Promise<boolean> => {
      const ok = await duplicateMediathekItem(entry);
      if (ok) refresh();
      return ok;
    },
    [refresh]
  );

  /** A new title for any entry; true when that worked. */
  const rename = useCallback(
    async (entry: EditableEntry, title: string): Promise<boolean> => {
      if (entry.kind === 'media') return update(entry.id, { title });
      const ok = await renameMediathekItem(entry, title);
      if (ok) {
        refresh();
        // The title of a blog article is its document's.
        if (entry.kind === 'office') {
          void queryClient.invalidateQueries({ queryKey: ['sites', 'blog'] });
        }
      }
      return ok;
    },
    [queryClient, refresh, update]
  );

  const lastPage = query.data?.pages.at(-1);
  return {
    entries,
    total: lastPage?.total ?? 0,
    hasMore: query.hasNextPage,
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    error: query.error ? 'Die Mediathek konnte nicht geladen werden.' : null,
    loadMore: () => void query.fetchNextPage(),
    remove,
    update,
    duplicate,
    rename,
  };
}
