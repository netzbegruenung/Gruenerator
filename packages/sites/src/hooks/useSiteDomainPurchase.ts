import { type SiteDomainOwner } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SITES_QUERY_KEY, toApiError } from './useSite';

const purchaseKey = (siteId: string) => [...SITES_QUERY_KEY, 'domain-purchase', siteId] as const;

/** Domain kaufen: ob es geht, die laufende Bestellung, suchen und bestellen. */
export function useSiteDomainPurchase(siteId: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: purchaseKey(siteId),
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteDomainPurchase({
        params: { id: siteId },
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    // While an order moves (payment, registry), look again now and then.
    refetchInterval: (q) => {
      const status = q.state.data?.order?.status;
      return status === 'paid' || status === 'registering' || status === 'awaiting_payment'
        ? 15_000
        : false;
    },
  });

  const search = useMutation({
    mutationFn: async (name: string) => {
      const res = await getContractsClient().sites.searchSiteDomainOffers({
        params: { id: siteId },
        body: { name },
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body.offers;
    },
  });

  const order = useMutation({
    mutationFn: async (input: { domain: string; owner: SiteDomainOwner }) => {
      const res = await getContractsClient().sites.orderSiteDomain({
        params: { id: siteId },
        body: input,
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: (body) =>
      queryClient.setQueryData(purchaseKey(siteId), { enabled: true, order: body.order }),
  });

  return {
    data: query.data ?? null,
    search: search.mutateAsync,
    order: order.mutateAsync,
    isBusy: search.isPending || order.isPending,
  };
}
