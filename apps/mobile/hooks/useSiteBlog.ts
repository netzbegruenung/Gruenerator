import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** The blog of a site in the app: the list and „Neuer Artikel“. Editing happens in the document. */
export const sitePostsQueryKey = (siteId: string) => ['sites', siteId, 'posts'] as const;

export function useSitePosts(siteId: string) {
  return useQuery({
    queryKey: sitePostsQueryKey(siteId),
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.listSitePosts({
        params: { id: siteId },
        query: {},
      });
      if (res.status !== 200) throw new Error('Die Artikel konnten nicht geladen werden');
      return res.body;
    },
  });
}

/** A new, empty draft; its document opens next. */
export function useCreateSitePost(siteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().siteBlog.createSitePost({
        params: { id: siteId },
        body: {},
      });
      if (res.status !== 201) {
        const error = (res.body as { error?: string } | null)?.error;
        throw new Error(error ?? 'Der Artikel konnte nicht angelegt werden');
      }
      return res.body.post;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(siteId) }),
  });
}
