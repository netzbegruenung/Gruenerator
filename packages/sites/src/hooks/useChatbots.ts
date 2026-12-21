import {
  type ChatbotListResponse,
  defaultSiteChatbotSettings,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SITES_QUERY_KEY, toApiError } from './useSite';

export const CHATBOTS_LIST_KEY = [...SITES_QUERY_KEY, 'chatbots'] as const;
const chatbotKey = (id: string) => [...SITES_QUERY_KEY, 'chatbot-by-id', id] as const;

/**
 * The Chatbots of the person (own and those of Websites she administers). `data` is null while
 * Chatbots are not open to her (the server answers 404): the overview then leaves the section out.
 */
export function useChatbots() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: CHATBOTS_LIST_KEY,
    retry: false,
    queryFn: async (): Promise<ChatbotListResponse | null> => {
      const res = await getContractsClient().chatbots.listChatbots();
      if (res.status === 404) return null;
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });

  const create = useMutation({
    mutationFn: async (settings?: SiteChatbotSettings) => {
      const res = await getContractsClient().chatbots.createChatbot({
        body: settings ?? {
          ...defaultSiteChatbotSettings('Neuer Chatbot'),
          name: 'Neuer Chatbot',
          enabled: false,
        },
      });
      if (res.status !== 201) throw toApiError(res);
      return res.body;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: CHATBOTS_LIST_KEY }),
  });

  return {
    data: query.data ?? null,
    available: query.data !== null && query.data !== undefined,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    create: create.mutateAsync,
    isCreating: create.isPending,
  };
}

/** One Chatbot by id, with its settings, usage and the notebooks to choose from. */
export function useChatbot(id: string | null) {
  const queryClient = useQueryClient();
  const key = chatbotKey(id ?? '');

  const query = useQuery({
    queryKey: key,
    enabled: !!id,
    retry: false,
    queryFn: async (): Promise<SiteChatbotResponse | null> => {
      const res = await getContractsClient().chatbots.getChatbot({ params: { id: id! } });
      if (res.status === 404) return null;
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });

  const save = useMutation({
    mutationFn: async (settings: SiteChatbotSettings) => {
      const res = await getContractsClient().chatbots.setChatbot({
        params: { id: id! },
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
      const res = await getContractsClient().chatbots.removeChatbot({ params: { id: id! } });
      if (res.status !== 204) throw toApiError(res);
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: CHATBOTS_LIST_KEY });
    },
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    save: save.mutateAsync,
    remove: remove.mutateAsync,
    isBusy: save.isPending || remove.isPending,
  };
}
