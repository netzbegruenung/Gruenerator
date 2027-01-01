import {
  type EarlyAccessAdminList,
  type EarlyAccessCountry,
  type EarlyAccessFeature,
  type EarlyAccessStage,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const LIST_KEY = ['admin-early-access'] as const;

export function useAdminEarlyAccess() {
  return useQuery<EarlyAccessAdminList>({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const result = await getContractsClient().earlyAccess.adminList();
      if (result.status !== 200) throw new Error('Der Vorabzugang konnte nicht geladen werden.');
      return result.body;
    },
  });
}

export function useSetEarlyAccessGranted() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      feature,
      granted,
    }: {
      userId: string;
      feature: EarlyAccessFeature;
      granted: boolean;
    }) => {
      const result = await getContractsClient().earlyAccess.adminSetGranted({
        params: { userId, feature },
        body: { granted },
      });
      if (result.status !== 200) throw new Error('Die Änderung ist fehlgeschlagen.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

/** Resolves to the number of waiting people that were let in. */
export function useSetFeatureStage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      feature,
      country,
      stage,
    }: {
      feature: EarlyAccessFeature;
      country: EarlyAccessCountry;
      stage: EarlyAccessStage;
    }) => {
      const result = await getContractsClient().earlyAccess.adminSetStage({
        params: { feature },
        body: { country, stage },
      });
      if (result.status !== 200) throw new Error('Die Änderung ist fehlgeschlagen.');
      return result.body.unlocked;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
}
