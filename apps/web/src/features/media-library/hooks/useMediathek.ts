import {
  type CanvasFormatId,
  type MediathekFilter,
  type MediathekItem,
  type MediathekMediaItem,
  type TrashKind,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  mediaApi,
  type MediaImageMetadata,
  type MediaItem,
  type MediaUpdateParams,
  type SortOrder,
  type UploadSource,
} from '@gruenerator/shared/media-library';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import apiClient from '../../../components/utils/apiClient';
import { invalidateAfterTrashChange } from '../../trash/invalidateAfterTrashChange';

/**
 * Under `['content']` because the endpoint is `/api/content/mediathek`: a restore
 * from the Papierkorb invalidates that prefix for every kind, Reels and canvases
 * included.
 */
export const MEDIATHEK_QUERY_KEY = ['content', 'mediathek'] as const;

const PAGE_SIZE = 50;

const TRASH_KIND = {
  media: 'shared_media',
  canvas: 'collaborative_document',
  video: 'subtitler_project',
  videoProject: 'collaborative_document',
  office: 'collaborative_document',
} as const satisfies Record<MediathekItem['kind'], TrashKind>;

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

/** A document, sheet, office presentation or board of the Workplace. */
export type OfficeEntry = Extract<MediathekEntry, { kind: 'office' }>;

const isBoard = (entry: OfficeEntry) => entry.document_subtype === 'boards';
// A canvas deck someone shared: it is a canvas, so it renames and deletes as one.
const isDeck = (entry: OfficeEntry) => entry.document_subtype === 'canvas';

/** Moves a document, deck or board to the Papierkorb; the status the server answered. */
async function removeOffice(entry: OfficeEntry): Promise<number> {
  const client = getContractsClient();
  if (isBoard(entry))
    return (await client.boards.deleteBoard({ params: { id: entry.id }, body: {} })).status;
  if (isDeck(entry)) return (await client.canvas.remove({ params: { id: entry.id } })).status;
  return (await client.docs.deleteDocument({ params: { id: entry.id } })).status;
}

async function renameOffice(entry: OfficeEntry, title: string): Promise<number> {
  const client = getContractsClient();
  if (isBoard(entry))
    return (await client.boards.updateBoard({ params: { id: entry.id }, body: { title } })).status;
  if (isDeck(entry))
    return (await client.canvas.update({ params: { id: entry.id }, body: { title } })).status;
  return (await client.docs.updateDocument({ params: { id: entry.id }, body: { title } })).status;
}

export function useMediathek(filters: {
  typ: MediathekFilter;
  search: string;
  sort: SortOrder;
  /** Narrows to the designs of one format. */
  format?: CanvasFormatId | null;
}) {
  const format = filters.format ?? null;
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: [...MEDIATHEK_QUERY_KEY, filters.typ, filters.search, filters.sort, format],
    queryFn: async ({ pageParam }) => {
      const res = await getContractsClient().content.listMediathek({
        query: {
          typ: filters.typ,
          sort: filters.sort,
          limit: String(PAGE_SIZE),
          offset: String(pageParam),
          ...(filters.search ? { search: filters.search } : {}),
          ...(format ? { format } : {}),
          office: '1',
        },
      });
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Die Mediathek konnte nicht geladen werden.');
      }
      return res.body;
    },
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
    async (entry: MediathekEntry): Promise<boolean> => {
      try {
        if (entry.kind === 'media') {
          if (!(await mediaApi.deleteMedia(entry.id)).success) return false;
        } else if (entry.kind === 'canvas') {
          const res = await getContractsClient().canvas.remove({ params: { id: entry.id } });
          if (res.status !== 200) return false;
        } else if (entry.kind === 'videoProject') {
          const res = await getContractsClient().videoProjects.delete({ params: { id: entry.id } });
          if (res.status !== 200) return false;
        } else if (entry.kind === 'office') {
          if ((await removeOffice(entry)) !== 200) return false;
        } else {
          await apiClient.delete(entry.deleteEndpoint.replace(/^\/api/, ''));
        }
      } catch (err) {
        console.warn('[useMediathek] delete failed', err);
        return false;
      }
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
    async (entry: Exclude<MediathekEntry, { kind: 'media' | 'office' }>): Promise<boolean> => {
      const client = getContractsClient();
      const res =
        entry.kind === 'canvas'
          ? await client.canvas.clone({ params: { id: entry.id }, body: {} })
          : entry.kind === 'videoProject'
            ? await client.videoProjects.duplicate({ params: { id: entry.id } })
            : await client.subtitler.duplicateProject({ params: { projectId: entry.id } });
      if (res.status === 201) refresh();
      return res.status === 201;
    },
    [refresh]
  );

  /** A new title for any entry; true when that worked. */
  const rename = useCallback(
    async (entry: MediathekEntry, title: string): Promise<boolean> => {
      if (entry.kind === 'media') return update(entry.id, { title });
      if (entry.kind === 'office') {
        const ok = (await renameOffice(entry, title)) === 200;
        if (ok) refresh();
        return ok;
      }
      const client = getContractsClient();
      const res =
        entry.kind === 'canvas'
          ? await client.canvas.update({ params: { id: entry.id }, body: { title } })
          : entry.kind === 'videoProject'
            ? await client.videoProjects.update({ params: { id: entry.id }, body: { title } })
            : await client.subtitler.updateProject({
                params: { projectId: entry.id },
                body: { title },
              });
      if (res.status === 200) refresh();
      return res.status === 200;
    },
    [refresh, update]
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
