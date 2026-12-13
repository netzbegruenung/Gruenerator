import { type FriendInsightsQuery, type FriendInsightsResponse } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

async function fetchFriendInsights(query: FriendInsightsQuery): Promise<FriendInsightsResponse> {
  const result = await getContractsClient().friends.insights({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch friend insights (HTTP ${result.status})`);
  }
  return result.body;
}

export function useFriendInsights(query: FriendInsightsQuery) {
  return useQuery({
    queryKey: ['admin-friend-insights', query],
    queryFn: () => fetchFriendInsights(query),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
