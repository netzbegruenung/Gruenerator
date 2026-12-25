import { type SiteChatbotResponse, type SiteChatbotSettings } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { CHATBOTS_LIST_KEY } from './useChatbots';
import { SITES_QUERY_KEY, toApiError } from './useSite';

const chatbotKey = (siteId: string) => [...SITES_QUERY_KEY, 'chatbot', siteId] as const;

/**
 * The Chatbot of a site. `available` is false while Chatbots are not open to this person (the
 * server answers 404): the settings then leave the row out.
 */
export function useSiteChatbot(siteId: string, enabled = true) {
  const queryClient = useQueryClient();
  const key = chatbotKey(siteId);

  const query = useQuery({
    queryKey: key,
    enabled,
    retry: false,
    queryFn: async (): Promise<SiteChatbotResponse | null> => {
      const res = await getContractsClient().sites.getSiteChatbot({ params: { id: siteId } });
      if (res.status === 404) return null;
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });

  const save = useMutation({
    mutationFn: async (settings: SiteChatbotSettings) => {
      const res = await getContractsClient().sites.setSiteChatbot({
        params: { id: siteId },
        body: settings,
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: (body) => {
      queryClient.setQueryData(key, body);
      void queryClient.invalidateQueries({ queryKey: CHATBOTS_LIST_KEY });
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().sites.removeSiteChatbot({ params: { id: siteId } });
      if (res.status !== 204) throw toApiError(res);
    },
    onSuccess: () => {
      queryClient.setQueryData<SiteChatbotResponse | null>(key, (old) =>
        old ? { ...old, chatbot: null, usage: [] } : old
      );
      void queryClient.invalidateQueries({ queryKey: CHATBOTS_LIST_KEY });
    },
  });

  return {
    data: query.data ?? null,
    available: query.data !== null && query.data !== undefined,
    isLoading: query.isLoading,
    save: save.mutateAsync,
    remove: remove.mutateAsync,
    isBusy: save.isPending || remove.isPending,
  };
}
