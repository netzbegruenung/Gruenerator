/**
 * The blog of one Website in the editor: articles and terms over the typed contracts client.
 * Every query sits under `['sites', 'blog', siteId]`, so a write refreshes the list, the open
 * article and the term counts together.
 */
import {
  type CreateSitePostBody,
  type PublicSitePost,
  type PublishSitePostBody,
  SITE_POST_CHANGED_CODE,
  type SitePost,
  type SitePostListItem,
  type SitePostStatus,
  type UpdateSitePostBody,
  emptyArticleDoc,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SitesApiError } from '../utils/errorHandler';

/** A refused blog write, with the code (`SITE_POST_CHANGED`) and the field problems it carried. */
export class BlogApiError extends SitesApiError {
  readonly code: string | null;
  readonly issues: { field: string; message: string }[];

  constructor(res: { status: number; body: unknown }) {
    const body = (res.body ?? {}) as {
      error?: string;
      code?: string;
      issues?: { field: string; message: string }[];
    };
    super(res.status, body.error ?? `HTTP ${res.status}`);
    this.name = 'BlogApiError';
    this.code = body.code ?? null;
    this.issues = body.issues ?? [];
  }

  /** Someone saved the article since it was read: reload instead of overwriting. */
  get changedElsewhere(): boolean {
    return this.code === SITE_POST_CHANGED_CODE;
  }
}

const blogKey = (siteId: string) => ['sites', 'blog', siteId] as const;
const postKey = (siteId: string, postId: string) => [...blogKey(siteId), 'post', postId] as const;

export interface SitePostFilter {
  status?: SitePostStatus;
  q?: string;
  term?: string;
}

export function useSitePosts(
  siteId: string,
  filter: SitePostFilter = {},
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery({
    enabled,
    queryKey: [...blogKey(siteId), 'list', filter],
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.listSitePosts({
        params: { id: siteId },
        query: filter,
      });
      if (res.status !== 200) throw new BlogApiError(res);
      return res.body;
    },
  });
}

export function useSitePost(
  siteId: string,
  postId: string,
  { refetchOnFocus = false }: { refetchOnFocus?: boolean } = {}
) {
  return useQuery({
    queryKey: postKey(siteId, postId),
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.getSitePost({
        params: { id: siteId, postId },
      });
      if (res.status === 404) return null;
      if (res.status !== 200) throw new BlogApiError(res);
      return res.body.post;
    },
    // The editor holds its own copy while typing; a refetch would reset the fields under it.
    // The panel asks for it anyway: somebody else may have published meanwhile.
    refetchOnWindowFocus: refetchOnFocus ? 'always' : false,
  });
}

/**
 * The article as publishing would freeze it now, read from the live document: what the preview
 * draws, what blocks publishing and what the Website will not show as written.
 */
export function useSitePostPreview(siteId: string, postId: string) {
  return useQuery({
    queryKey: [...blogKey(siteId), 'preview', postId],
    retry: false,
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.previewSitePost({
        params: { id: siteId, postId },
      });
      if (res.status !== 200) throw new BlogApiError(res);
      return res.body;
    },
  });
}

export function useSiteTerms(siteId: string) {
  return useQuery({
    queryKey: [...blogKey(siteId), 'terms'],
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.listSiteTerms({ params: { id: siteId } });
      if (res.status !== 200) throw new BlogApiError(res);
      return res.body.terms;
    },
  });
}

/** Writes on one article; each answers the saved article and refreshes the rest of the blog. */
export function useSitePostActions(siteId: string, { onTrashed }: { onTrashed?: () => void } = {}) {
  const queryClient = useQueryClient();
  const client = getContractsClient().siteBlog;
  const saved = (post: SitePost) => {
    queryClient.setQueryData(postKey(siteId, post.id), post);
    void queryClient.invalidateQueries({
      queryKey: blogKey(siteId),
      predicate: (query) => query.queryKey[3] !== 'post',
    });
    return post;
  };

  const create = useMutation({
    mutationFn: async (body: CreateSitePostBody) => {
      const res = await client.createSitePost({ params: { id: siteId }, body });
      if (res.status !== 201) throw new BlogApiError(res);
      // The new article is a new document.
      for (const queryKey of [['documents', 'list'], ['content'], ['recent-activity']]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      return saved(res.body.post);
    },
  });
  const update = useMutation({
    // The editor shows its own outcome (save state, conflict banner, toast).
    meta: { silent: true },
    mutationFn: async ({ postId, body }: { postId: string; body: UpdateSitePostBody }) => {
      const res = await client.updateSitePost({ params: { id: siteId, postId }, body });
      if (res.status !== 200) throw new BlogApiError(res);
      return saved(res.body.post);
    },
  });
  const publish = useMutation({
    // The editor shows its own outcome (save state, conflict banner, toast).
    meta: { silent: true },
    mutationFn: async ({ postId, body }: { postId: string; body: PublishSitePostBody }) => {
      const res = await client.publishSitePost({ params: { id: siteId, postId }, body });
      if (res.status !== 200) throw new BlogApiError(res);
      return saved(res.body.post);
    },
  });
  const trash = useMutation({
    mutationFn: async (postId: string) => {
      const res = await client.deleteSitePost({ params: { id: siteId, postId }, body: {} });
      if (res.status !== 204) throw new BlogApiError(res);
      queryClient.removeQueries({ queryKey: postKey(siteId, postId) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: blogKey(siteId) }),
        // The document is no article any more; whoever asked about it may be gone by now.
        queryClient.invalidateQueries({ queryKey: ['sites', 'post-of-document'] }),
      ]);
    },
    // Here, not on `mutate`: the server closes the room, and the panel unmounts with it.
    onSuccess: onTrashed,
  });
  return { create, update, publish, trash };
}

/**
 * The published articles as the block „Neueste Artikel“ shows them in the editor. The list
 * carries the working copy, not the frozen state, and no text: close enough for a card.
 */
export function useLatestPostsPreview(siteId: string): PublicSitePost[] {
  const { data } = useSitePosts(siteId, { status: 'published' });
  return (data?.posts ?? []).map(toPreviewPost);
}

function toPreviewPost(item: SitePostListItem): PublicSitePost {
  return {
    slug: item.slug,
    title: item.title,
    excerpt: item.excerpt,
    body: emptyArticleDoc(),
    coverImage: item.coverImage,
    coverImageFocus: null,
    authorName: '',
    metaDescription: '',
    publishedAt: item.publishedAt ?? item.updatedAt,
    updatedAt: item.updatedAt,
    categories: item.categories,
    tags: item.tags,
  };
}
