/**
 * Websites connected to the account.
 *
 * Used by the notebook WordPress source: the notebook only stores a
 * `websiteId`, so it needs this catalogue to resolve a name and URL from it —
 * and to connect, refresh and remove websites (since 21.12.2026 the only
 * surface for that; the settings tab is gone).
 */
import { type UserWebsite } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const QUERY_KEY = ['user-websites'] as const;

const userWebsitesQuery = {
  queryKey: QUERY_KEY,
  queryFn: async (): Promise<UserWebsite[]> => {
    const result = await getContractsClient().userWebsites.listWebsites();
    if (result.status !== 200)
      throw new ApiError(result.status, 'Websites konnten nicht geladen werden.');
    return result.body.websites;
  },
  staleTime: 5 * 60 * 1000,
};

export function useUserWebsites() {
  return useQuery(userWebsitesQuery);
}

export function useAddUserWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (siteUrl: string): Promise<UserWebsite> => {
      const result = await getContractsClient().userWebsites.addWebsite({
        body: { site_url: siteUrl },
      });
      if (result.status === 200) return result.body.website;
      const body = result.body as { error?: string } | undefined;
      throw new ApiError(result.status, body?.error || 'Website konnte nicht verbunden werden.');
    },
    // The caller (the notebook's WordpressPanel) shows the reason itself; a
    // "REST-API deaktiviert" 422 is the user's site, not our bug, and must not
    // also toast or reach GlitchTip.
    meta: { silent: true },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

export function useRefreshUserWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (websiteId: string): Promise<UserWebsite> => {
      const result = await getContractsClient().userWebsites.refreshWebsite({
        params: { id: websiteId },
        body: {},
      });
      if (result.status === 200) return result.body.website;
      const body = result.body as { error?: string } | undefined;
      throw new ApiError(result.status, body?.error || 'Website konnte nicht aktualisiert werden.');
    },
    meta: { silent: true },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

export function useDeleteUserWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (websiteId: string): Promise<void> => {
      const result = await getContractsClient().userWebsites.deleteWebsite({
        params: { id: websiteId },
      });
      if (result.status !== 200)
        throw new ApiError(result.status, 'Website konnte nicht entfernt werden.');
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ['notebook', 'collection'] }),
        queryClient.invalidateQueries({ queryKey: ['notebookCollections'] }),
      ]),
  });
}
