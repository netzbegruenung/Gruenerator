import { type WrappedMe } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

/** The personal chapter, computed live by the server. */
export function useWrappedMe() {
  return useQuery({
    queryKey: ['wrapped', 'me'] as const,
    queryFn: async (): Promise<WrappedMe> => {
      const result = await getContractsClient().wrapped.getMe();
      if (result.status !== 200)
        throw new ApiError(result.status, 'Dein Wrapped konnte nicht geladen werden.');
      return result.body;
    },
    staleTime: 5 * 60 * 1000,
  });
}
