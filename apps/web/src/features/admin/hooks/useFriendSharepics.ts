import {
  type FriendSharepicsQuery,
  type FriendSharepicsResponse,
  type FriendSharepicTrendsQuery,
  type FriendSharepicTrendsResponse,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

type GalleryFilters = Omit<FriendSharepicsQuery, 'cursor'>;

async function fetchGalleryPage(
  filters: GalleryFilters,
  cursor: string | null
): Promise<FriendSharepicsResponse> {
  const query: FriendSharepicsQuery = cursor ? { ...filters, cursor } : filters;
  const result = await getContractsClient().friends.sharepics({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch friend sharepics (HTTP ${result.status})`);
  }
  return result.body;
}

/** Galerie der Entwürfe; „Mehr laden" geht über `nextCursor` (Keyset, kein Offset). */
export function useFriendSharepics(filters: GalleryFilters) {
  return useInfiniteQuery({
    queryKey: ['admin-friend-sharepics', filters],
    queryFn: ({ pageParam }) => fetchGalleryPage(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

async function fetchTrends(
  query: FriendSharepicTrendsQuery
): Promise<FriendSharepicTrendsResponse> {
  const result = await getContractsClient().friends.sharepicTrends({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch sharepic trends (HTTP ${result.status})`);
  }
  return result.body;
}

export function useFriendSharepicTrends(query: FriendSharepicTrendsQuery) {
  return useQuery({
    queryKey: ['admin-friend-sharepic-trends', query],
    queryFn: () => fetchTrends(query),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
