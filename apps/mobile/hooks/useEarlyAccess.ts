import { type EarlyAccessFeature, earlyAccessFeatureSchema } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { DEV_AUTH_BYPASS } from '../services/devAuth';

const ALL: ReadonlySet<EarlyAccessFeature> = new Set(earlyAccessFeatureSchema.options);

/**
 * The features this person may use that are not open to everybody, as web's
 * `useAllowedTools`: who that is, an instance admin sets per country, and the
 * server answers (`hasEarlyAccess`). Instance admins see all without asking.
 * While that is loading, none.
 */
export function useAllowedFeatures(): {
  allowed: ReadonlySet<EarlyAccessFeature>;
  isLoading: boolean;
} {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { data, isLoading } = useQuery({
    queryKey: ['early-access', userId],
    queryFn: async () => {
      const res = await getContractsClient().earlyAccess.list();
      if (res.status !== 200) throw new Error('Der Zugang konnte nicht geladen werden.');
      return res.body.entries;
    },
    enabled: !isAdmin && userId !== null,
    // An unlock shows when the person comes back from the mail or the notification.
    refetchOnWindowFocus: true,
  });
  const allowed = useMemo<ReadonlySet<EarlyAccessFeature>>(() => {
    if (isAdmin) return ALL;
    const granted = (data ?? []).filter(({ status }) => status === 'granted');
    return new Set(granted.map(({ feature }) => feature));
  }, [isAdmin, data]);
  return { allowed, isLoading };
}
