import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { articlePublishOutcome } from '../components/sites/blog/siteBlog';

/**
 * The blog of a site in the app: its articles, and what the article screen manages outside the
 * editor (create, publish, take offline, delete). Every call is a REST endpoint of
 * `siteBlogContract`; texts and pictures are written in the web editor only.
 */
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

/** A new, empty draft; the editor opens on it. */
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

export function usePublishSitePost(siteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: { postId: string; rev: number; publish: boolean }) => {
      const res = await getContractsClient().siteBlog.publishSitePost({
        params: { id: siteId, postId: args.postId },
        body: { action: args.publish ? 'publish' : 'unpublish', rev: args.rev },
      });
      return articlePublishOutcome(res);
    },
    // Also after a conflict: the list then carries the new rev for the next try.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(siteId) }),
  });
}

export function useDeleteSitePost(siteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (postId: string) => {
      const res = await getContractsClient().siteBlog.deleteSitePost({
        params: { id: siteId, postId },
        body: {},
      });
      if (res.status !== 204) throw new Error('Der Artikel konnte nicht gelöscht werden');
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(siteId) }),
  });
}
