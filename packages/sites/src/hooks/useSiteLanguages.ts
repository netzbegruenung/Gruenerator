import {
  type SiteLanguage,
  type SiteLanguagesResponse,
  type SiteVersionLanguage,
  type UpdateSiteLanguagesBody,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SITES_QUERY_KEY, toApiError, useSite } from './useSite';

const languagesKey = (siteId: string) => [...SITES_QUERY_KEY, 'languages', siteId] as const;
const textsKey = (siteId: string, language: SiteVersionLanguage) =>
  [...languagesKey(siteId), language] as const;
/** How often a version that is being written is asked for. */
const POLL_MS = 3000;

/** The language versions of the open site, for its admins; polled while one is being written. */
export function useSiteLanguages() {
  const { site, role } = useSite();
  const siteId = site?.id ?? '';
  const queryClient = useQueryClient();
  const key = languagesKey(siteId);
  const store = (body: SiteLanguagesResponse) => queryClient.setQueryData(key, body);

  const query = useQuery({
    queryKey: key,
    enabled: siteId !== '' && role === 'admin',
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteLanguages({ params: { id: siteId } });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    refetchInterval: ({ state }) =>
      state.data?.versions.some((version) => version.status === 'working') ? POLL_MS : false,
  });

  const update = useMutation({
    mutationFn: async (body: UpdateSiteLanguagesBody) => {
      const res = await getContractsClient().sites.updateSiteLanguages({
        params: { id: siteId },
        body,
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: store,
  });

  const make = useMutation({
    mutationFn: async (language: SiteVersionLanguage) => {
      const res = await getContractsClient().sites.makeSiteLanguage({
        params: { id: siteId, language },
        body: {},
      });
      if (res.status !== 202) throw toApiError(res);
      return res.body;
    },
    onSuccess: store,
  });

  const remove = useMutation({
    mutationFn: async (language: SiteVersionLanguage) => {
      const res = await getContractsClient().sites.deleteSiteLanguage({
        params: { id: siteId, language },
      });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: store,
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    update: update.mutateAsync,
    make: make.mutateAsync,
    remove: remove.mutateAsync,
    isBusy: update.isPending || make.isPending || remove.isPending,
  };
}

/** Whether the editor offers the tab „Sprachen“: an admin switched languages on. */
export function useLanguagesEnabled(): boolean {
  return useSiteLanguages().data?.enabled ?? false;
}

export function useSiteTranslationTexts(siteId: string, language: SiteLanguage) {
  const queryClient = useQueryClient();
  const key = textsKey(siteId, language);
  const params = { id: siteId, language };
  const query = useQuery({
    queryKey: key,
    // Opened to correct it: a run may have changed the texts since.
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteTranslationTexts({ params });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });
  const save = useMutation({
    mutationFn: async (body: { key: string; text: string }) => {
      const res = await getContractsClient().sites.setSiteTranslationText({ params, body });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: (body) => queryClient.setQueryData(key, body),
  });
  return { texts: query.data?.texts ?? null, save: save.mutateAsync, isSaving: save.isPending };
}

export function useSiteEasyText(siteId: string) {
  const queryClient = useQueryClient();
  const key = textsKey(siteId, 'leichte-sprache');
  const params = { id: siteId };
  const query = useQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteEasyText({ params });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
  });
  const save = useMutation({
    mutationFn: async (body: { text: string; publish: boolean }) => {
      const res = await getContractsClient().sites.setSiteEasyText({ params, body });
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    onSuccess: (body) => {
      queryClient.setQueryData(key, body);
      return queryClient.invalidateQueries({ queryKey: languagesKey(siteId), exact: true });
    },
  });
  return { data: query.data ?? null, save: save.mutateAsync, isSaving: save.isPending };
}
