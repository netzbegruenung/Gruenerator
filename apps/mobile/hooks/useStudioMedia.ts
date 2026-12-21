import { getRecentShares } from '@gruenerator/shared/share';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { DEV_FIXTURES_ENABLED, DEV_SHARES } from '../services/devFixtures';

import { toProfilbildItems } from './studioMediaMapping';
import { type RecentItem } from './useRecentActivity';

/**
 * How many image shares the Profilbilder are picked from.
 *
 * `/share/recent` is the bounded endpoint — server-capped at 20, the number web
 * asks for too. `/share/my` has no limit at all and answers with the service
 * default of 100 rows. If the cap bites, the fix is a `limit` on `/share/my`
 * rather than a bigger number here — 20 is this endpoint's ceiling.
 */
const RECENT_SHARES_LIMIT = 20;

const sharesQuery = {
  queryKey: ['studio', 'shares', 'image'] as const,
  // The dev bypass authenticates client-side, so every list endpoint
  // answers 401 — without fixtures this screen would show nothing but its
  // error state under the very flag that exists to lay it out.
  queryFn: async () =>
    DEV_FIXTURES_ENABLED ? DEV_SHARES : (await getRecentShares(RECENT_SHARES_LIMIT)).shares,
  staleTime: 30_000,
};

/**
 * Saved Profilbilder among the latest shares. `/share/recent` has no type
 * filter, so a Profilbild older than the last twenty shares of any kind drops
 * out (#4599).
 */
export function useRecentProfilbilder(): { items: RecentItem[]; isPending: boolean } {
  const { data, isPending } = useQuery(sharesQuery);
  const items = useMemo(() => toProfilbildItems(data ?? []), [data]);
  return { items, isPending };
}
