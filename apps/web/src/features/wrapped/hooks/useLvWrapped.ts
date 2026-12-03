import { type WrappedLv } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

/** One Landesverband story; `null` while it is not published (404). */
export function useLvWrapped(lvId: string, preview: boolean) {
  return useQuery({
    queryKey: ['wrapped', 'lv', lvId, preview] as const,
    queryFn: async (): Promise<WrappedLv | null> => {
      const result = await getContractsClient().wrapped.getLv({
        params: { lvId: lvId as WrappedLv['lvId'] },
        query: preview ? { preview: '1' } : {},
      });
      if (result.status === 404) return null;
      if (result.status !== 200)
        throw new ApiError(result.status, 'Wrapped konnte nicht geladen werden.');
      return result.body;
    },
    staleTime: 5 * 60 * 1000,
  });
}
