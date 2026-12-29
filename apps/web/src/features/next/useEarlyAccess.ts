import { type EarlyAccessEntry, type EarlyAccessFeature } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { servesPath } from '../../config/product';
import { useAuthStore } from '../../stores/authStore';

export const EARLY_ACCESS_KEY = ['early-access'] as const;

/**
 * What the person asked for and what is unlocked. Read again on focus, so an unlock shows without
 * signing in again. A product without „Next“ has no such API to ask.
 */
export function useEarlyAccess(enabled = true) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return useQuery<EarlyAccessEntry[]>({
    queryKey: [...EARLY_ACCESS_KEY, userId],
    queryFn: async () => {
      const result = await getContractsClient().earlyAccess.list();
      if (result.status !== 200) throw new Error('Dein Vorabzugang konnte nicht geladen werden.');
      return result.body.entries;
    },
    enabled: enabled && userId !== null && servesPath('/next'),
    refetchOnWindowFocus: 'always',
  });
}

export function useRequestEarlyAccess() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return useMutation({
    mutationFn: async (features: EarlyAccessFeature[]) => {
      const result = await getContractsClient().earlyAccess.update({ body: { features } });
      if (result.status !== 200) throw new Error('Die Anfrage konnte nicht gespeichert werden.');
      return result.body.entries;
    },
    onSuccess: (entries) => queryClient.setQueryData([...EARLY_ACCESS_KEY, userId], entries),
  });
}
