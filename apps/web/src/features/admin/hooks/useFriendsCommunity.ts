import {
  type CommunityPostListResponse,
  type SharepicQualityListResponse,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useInfiniteQuery } from '@tanstack/react-query';

async function fetchSharepics(cursor: string | null): Promise<SharepicQualityListResponse> {
  const result = await getContractsClient().adminSharepicQuality.list({
    query: cursor ? { cursor } : {},
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch sharepic samples (HTTP ${result.status})`);
  }
  return result.body;
}

async function fetchPosts(cursor: string | null): Promise<CommunityPostListResponse> {
  const result = await getContractsClient().adminSharepicQuality.listPosts({
    query: cursor ? { cursor } : {},
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch community posts (HTTP ${result.status})`);
  }
  return result.body;
}

/** Geteilte Chat-Sharepics, neueste zuerst; „Mehr laden" geht über `nextCursor`. */
export function useSharepicQualitySamples() {
  return useInfiniteQuery({
    queryKey: ['admin-sharepic-quality'],
    queryFn: ({ pageParam }) => fetchSharepics(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Geteilte Social-Posts, geblättert wie die Sharepics. */
export function useCommunityPosts() {
  return useInfiniteQuery({
    queryKey: ['admin-community-posts'],
    queryFn: ({ pageParam }) => fetchPosts(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
