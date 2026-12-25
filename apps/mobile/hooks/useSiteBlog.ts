import {
  SITE_POST_CHANGED_CODE,
  siteBlogErrorSchema,
  type SitePost,
  type UpdateSitePostBody,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { articlePublishOutcome } from '../components/sites/blog/siteBlog';

/**
 * The blog of a site in the app: its articles, one article to edit, and what the article screen
 * does besides (create, publish, take offline, delete). Every call is a REST endpoint of
 * `siteBlogContract`; a write carries the `rev` of the last read, so the app never overwrites a
 * change made meanwhile in the web editor or the chat.
 */
export const sitePostsQueryKey = (siteId: string) => ['sites', siteId, 'posts'] as const;
export const sitePostQueryKey = (siteId: string, postId: string) =>
  ['sites', siteId, 'posts', postId] as const;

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

/** One article with its text, for the editor. */
export function useSitePost(siteId: string, postId: string) {
  return useQuery({
    queryKey: sitePostQueryKey(siteId, postId),
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.getSitePost({
        params: { id: siteId, postId },
      });
      if (res.status !== 200) throw new Error('Der Artikel konnte nicht geladen werden');
      return res.body.post;
    },
  });
}

export type SaveOutcome =
  { kind: 'ok'; post: SitePost } | { kind: 'changed' } | { kind: 'failed'; message: string };

/** Saves the working copy; `changed` when someone else saved first (stale `rev`). */
export function useUpdateSitePost(siteId: string, postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateSitePostBody): Promise<SaveOutcome> => {
      const res = await getContractsClient().siteBlog.updateSitePost({
        params: { id: siteId, postId },
        body,
      });
      if (res.status === 200) return { kind: 'ok', post: res.body.post };
      const parsed = siteBlogErrorSchema.safeParse(res.body);
      if (res.status === 409 && parsed.success && parsed.data.code === SITE_POST_CHANGED_CODE) {
        return { kind: 'changed' };
      }
      return {
        kind: 'failed',
        message: parsed.success
          ? parsed.data.error
          : 'Der Artikel konnte nicht gespeichert werden.',
      };
    },
    onSuccess: (outcome) => {
      if (outcome.kind === 'ok')
        queryClient.setQueryData(sitePostQueryKey(siteId, postId), outcome.post);
      void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(siteId), exact: true });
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
    // Also after a conflict: list and article then carry the new rev for the next try.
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
