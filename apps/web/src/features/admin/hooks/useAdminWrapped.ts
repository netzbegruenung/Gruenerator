import {
  type WrappedAdminStatus,
  type WrappedComputeBody,
  type WrappedComputeResponse,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const STATUS_KEY = ['admin-wrapped-status'] as const;

export function useWrappedAdminStatus() {
  return useQuery<WrappedAdminStatus>({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminWrapped.getStatus();
      if (result.status !== 200) throw new Error('Der Wrapped-Stand konnte nicht geladen werden.');
      return result.body;
    },
  });
}

/** One run: `dry` checks coverage, `compute` writes drafts, `publish` releases them. */
export function useWrappedRun() {
  const qc = useQueryClient();
  return useMutation<WrappedComputeResponse, Error, WrappedComputeBody>({
    mutationFn: async (body) => {
      const result = await getContractsClient().adminWrapped.run({ body });
      if (result.status !== 200) throw new Error('Der Wrapped-Lauf ist fehlgeschlagen.');
      return result.body;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: STATUS_KEY }),
  });
}
