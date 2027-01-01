import { type SiteDomainResponse } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SITES_QUERY_KEY, toApiError } from './useSite';

const domainKey = (siteId: string) => [...SITES_QUERY_KEY, 'domain', siteId] as const;

/** The own domain of a site: its records, its state, and the three things one can do with it. */
export function useSiteDomain(siteId: string) {
  const queryClient = useQueryClient();
  const key = domainKey(siteId);
  const store = (body: SiteDomainResponse) => queryClient.setQueryData(key, body);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteDomain({ params: { id: siteId } });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });

  const connect = useMutation({
    mutationFn: async (hostname: string) => {
      const res = await getContractsClient().sites.setSiteDomain({
        params: { id: siteId },
        body: { hostname },
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: store,
  });

  const check = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().sites.checkSiteDomain({
        params: { id: siteId },
        body: {},
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: store,
  });

  const disconnect = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().sites.removeSiteDomain({ params: { id: siteId } });
      if (res.status !== 204) throw toApiError(res);
    },
    onSuccess: () =>
      queryClient.setQueryData<SiteDomainResponse>(key, (old) =>
        old ? { ...old, domain: null } : old
      ),
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    connect: connect.mutateAsync,
    check: check.mutateAsync,
    disconnect: disconnect.mutateAsync,
    isBusy: connect.isPending || check.isPending || disconnect.isPending,
  };
}
