/**
 * Whether a document is a blog article, for the docs editor. This module stays free of the rest
 * of `packages/sites`: every document asks, only an article loads the panel behind it.
 */
import {
  ARTICLE_TEXT_STORED,
  DEFAULT_DOC_TITLES,
  type OwnedArticle,
  type SitePostOfDocument,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

export const postOfDocumentKey = (documentId: string | null) =>
  ['sites', 'post-of-document', documentId] as const;

/** `documentId` null asks nothing (guests). */
export function usePostOfDocument(documentId: string | null) {
  return useQuery({
    queryKey: postOfDocumentKey(documentId),
    enabled: documentId !== null,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await getContractsClient().siteBlog.getPostOfDocument({
        params: { documentId: documentId! },
      });
      // No answer means no panel; the document works without it.
      return res.status === 200 ? res.body : null;
    },
  });
}

/** `deleteOnly`: a role on the Website, but no access to Websites. */
export type BlogPanelRef = (SitePostOfDocument & { deleteOnly?: boolean }) | OwnedArticle;

/** Whether the own changes of title and text are on the server. */
export type FlushResult = 'ok' | 'offline' | 'rename-failed';

/**
 * What the panel is about; null hides it. The article itself needs access to Websites; the
 * document's owner always gets what deleting takes.
 */
export function blogPanelRef(
  found: { post: SitePostOfDocument | null; ownedArticle: OwnedArticle | null } | null | undefined,
  { canSeeSites, ownsDocument }: { canSeeSites: boolean; ownsDocument: boolean }
): BlogPanelRef | null {
  if (!found) return null;
  if (found.post) {
    if (canSeeSites) return found.post;
    return ownsDocument ? { ...found.post, deleteOnly: true } : null;
  }
  return found.ownedArticle;
}

interface StatelessSource {
  on: (event: 'stateless', listener: (data: { payload: string }) => void) => unknown;
  off: (event: 'stateless', listener: (data: { payload: string }) => void) => unknown;
}

/**
 * Reads the article anew once the collab service has noted a changed text, and the document
 * too while it still has a default title: the service names it after its first line.
 */
export function useArticleTextRefresh(
  provider: StatelessSource | null,
  documentId: string | null
): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!provider) return;
    const onStateless = ({ payload }: { payload: string }) => {
      if (payload === ARTICLE_TEXT_STORED) {
        void queryClient.invalidateQueries({ queryKey: ['sites', 'blog'] });
        const queryKey = ['document', documentId];
        const title = queryClient.getQueryData<{ title: string }>(queryKey)?.title;
        if (title !== undefined && DEFAULT_DOC_TITLES.includes(title)) {
          void queryClient.invalidateQueries({ queryKey, exact: true });
        }
      }
    };
    provider.on('stateless', onStateless);
    return () => {
      provider.off('stateless', onStateless);
    };
  }, [provider, documentId, queryClient]);
}
