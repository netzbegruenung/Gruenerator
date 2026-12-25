import { type SharepicQualityListResponse } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useInfiniteQuery } from '@tanstack/react-query';

async function fetchPage(cursor: string | null): Promise<SharepicQualityListResponse> {
  const result = await getContractsClient().adminSharepicQuality.list({
    query: cursor ? { cursor } : {},
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch sharepic samples (HTTP ${result.status})`);
  }
  return result.body;
}

/** Freigegebene Chat-Sharepics, neueste zuerst; „Mehr laden" geht über `nextCursor`. */
export function useSharepicQualitySamples() {
  return useInfiniteQuery({
    queryKey: ['admin-sharepic-quality'],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
