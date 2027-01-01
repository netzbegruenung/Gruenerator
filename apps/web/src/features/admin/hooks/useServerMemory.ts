import { type ServerMemoryRange, type ServerMemoryResponse } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

async function fetchServerMemory(range: ServerMemoryRange): Promise<ServerMemoryResponse> {
  const result = await getContractsClient().adminServerMemory.get({ query: { range } });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch server memory (HTTP ${result.status})`);
  }
  return result.body;
}

/** The workers report once a minute; refetching sooner shows nothing new. */
export function useServerMemory(range: ServerMemoryRange) {
  return useQuery({
    queryKey: ['admin-server-memory', range],
    queryFn: () => fetchServerMemory(range),
    staleTime: 60_000,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
}
