import {
  fetchItemUsage,
  getContractsClient,
  itemUsageKey,
  type ItemUsageType,
} from '@gruenerator/shared/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useOptimizedAuth } from '../../hooks/useAuth';

export { type ItemUsageType };

/**
 * Fetches the current user's usage aggregate for one item type as a
 * `{ itemId → { useCount, lastUsedAt } }` map, ready to feed `sortByUsage`.
 * Powers "favourites first" ordering of static client lists (system notebooks
 * / agents). Server-sorted lists (user notebooks / agents) don't need this.
 */
export function useItemUsage(type: ItemUsageType) {
  const { user, isAuthenticated, loading: authLoading } = useOptimizedAuth();
  return useQuery({
    queryKey: itemUsageKey(type),
    // Gate on resolved auth: the sidebar mounts before the auth bootstrap
    // finishes, and an ungated query 401s during the login redirect.
    enabled: !!user?.id && isAuthenticated && !authLoading,
    queryFn: () => fetchItemUsage(type),
    // Ordering rarely changes within a session; avoid refetch churn.
    staleTime: 60_000,
  });
}

/**
 * Records one use of an item when the page for it opens (once per id and
 * mount). Fire-and-forget: a failed write must never disturb the page.
 */
export function useRecordItemUsage(type: ItemUsageType, itemId: string | null) {
  const { user, isAuthenticated } = useOptimizedAuth();
  const queryClient = useQueryClient();
  const enabled = !!user?.id && isAuthenticated;
  useEffect(() => {
    if (!enabled || !itemId) return;
    void getContractsClient()
      .itemUsage.recordUsage({ body: { type, item_id: itemId } })
      .then(() => queryClient.invalidateQueries({ queryKey: itemUsageKey(type) }))
      .catch(() => {});
  }, [enabled, type, itemId, queryClient]);
}
