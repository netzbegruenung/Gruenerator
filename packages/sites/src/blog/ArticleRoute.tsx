/**
 * `/sites/<handle>/blog/<postId>`: an article is written in its document, so the address leads
 * there for good (shipped app versions still open it). `children` is what shows for an article
 * from before articles had a document. The old editor saves no text of a document-backed
 * article, so it shows only once the list says that there is no document.
 */
import { type ReactNode, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { EditorSkeleton } from '../editor/EditorSkeleton';
import { useSitesPaths } from '../SitesContext';

import { ArticleNotFound } from './ArticleEditorPage';
import { useSitePosts } from './blogApi';

export function ArticleRoute({
  siteId,
  handle,
  postId,
  children,
}: {
  siteId: string;
  handle: string;
  /** `null` on every other view; the component stays, so the editor is not remounted. */
  postId: string | null;
  children: ReactNode;
}) {
  const paths = useSitesPaths();
  const { search } = useLocation();
  // The list, not the article: it answers also while the text cannot be read.
  const { data, isFetching, isError, refetch } = useSitePosts(
    siteId,
    {},
    { enabled: postId !== null }
  );
  const post = data?.posts.find((p) => p.id === postId);
  // Kept once decided: deleting it in the old editor takes it off the list before that leaves.
  const [kept, setKept] = useState<string | null>(null);
  if (post && !post.documentId && kept !== postId) setKept(postId);

  if (postId === null || kept === postId) return children;
  if (post?.documentId) {
    const [path, query] = paths.articleDocument(post.documentId).split('?');
    // Merged, not appended: the redirect must give the same address however often it runs.
    const params = new URLSearchParams(query);
    for (const [key, value] of new URLSearchParams(search)) {
      if (!params.has(key)) params.append(key, value);
    }
    return <Navigate to={`${path}?${params.toString()}`} replace />;
  }
  if (post) return children;
  if (isFetching) return <EditorSkeleton label="Artikel wird geöffnet" />;
  if (isError) {
    return (
      <LoadErrorState
        title="Der Artikel konnte nicht geladen werden"
        onRetry={() => void refetch()}
      />
    );
  }
  return <ArticleNotFound handle={handle} />;
}
