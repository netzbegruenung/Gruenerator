import {
  type AdminEnergyQuery,
  type AdminStatsQuery,
  type GetAdminEnergyResponseDto,
  type GetAdminStatsResponseDto,
  type GetVorlagenNutzungResponseDto,
  type VorlagenNutzungQuery,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

async function fetchAdminStats(query: AdminStatsQuery): Promise<GetAdminStatsResponseDto> {
  const result = await getContractsClient().adminStats.getStats({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch admin statistics (HTTP ${result.status})`);
  }
  return result.body;
}

/** The server caches for 15 minutes; refetching sooner shows nothing new. */
export function useAdminStats(query: AdminStatsQuery) {
  return useQuery({
    queryKey: ['admin-stats', query],
    queryFn: () => fetchAdminStats(query),
    staleTime: 15 * 60_000,
    placeholderData: keepPreviousData,
  });
}

async function fetchVorlagenNutzung(
  query: VorlagenNutzungQuery
): Promise<GetVorlagenNutzungResponseDto> {
  const result = await getContractsClient().adminStats.getVorlagenNutzung({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch Vorlagen usage (HTTP ${result.status})`);
  }
  return result.body;
}

/** How often each Vorlage was used in the window; a live count, not cached on the server. */
export function useVorlagenNutzung(query: VorlagenNutzungQuery) {
  return useQuery({
    queryKey: ['admin-stats-vorlagen', query],
    queryFn: () => fetchVorlagenNutzung(query),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

async function fetchAdminEnergy(query: AdminEnergyQuery): Promise<GetAdminEnergyResponseDto> {
  const result = await getContractsClient().adminStats.getEnergy({ query });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch energy per turn (HTTP ${result.status})`);
  }
  return result.body;
}

/** Energy, model calls and cache share per chat turn; computed live on the server. */
export function useAdminEnergy(query: AdminEnergyQuery) {
  return useQuery({
    queryKey: ['admin-stats-energy', query],
    queryFn: () => fetchAdminEnergy(query),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}
