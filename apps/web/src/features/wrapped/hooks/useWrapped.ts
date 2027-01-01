import { type WrappedIndexResponse } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

/** The edition, its platform story and the LV stories on offer. `preview` shows unpublished drafts to instance admins. */
export function useWrapped(preview: boolean) {
  return useQuery({
    queryKey: ['wrapped', 'index', preview] as const,
    queryFn: async (): Promise<WrappedIndexResponse> => {
      const result = await getContractsClient().wrapped.getIndex({
        query: preview ? { preview: '1' } : {},
      });
      if (result.status !== 200)
        throw new ApiError(result.status, 'Wrapped konnte nicht geladen werden.');
      return result.body;
    },
    staleTime: 5 * 60 * 1000,
  });
}
