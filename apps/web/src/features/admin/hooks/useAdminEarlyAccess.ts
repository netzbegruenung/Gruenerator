import { type EarlyAccessAdminEntry, type EarlyAccessFeature } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const LIST_KEY = ['admin-early-access'] as const;

export function useAdminEarlyAccess() {
  return useQuery<EarlyAccessAdminEntry[]>({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const result = await getContractsClient().earlyAccess.adminList();
      if (result.status !== 200) throw new Error('Die Anfragen konnten nicht geladen werden.');
      return result.body.entries;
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
