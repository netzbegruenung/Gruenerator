/**
 * `/sites/<handle>/blog/<postId>`: an article is written in its document, so the address leads
 * there for good (shipped app versions still open it). `children` is what shows for an article
 * from before articles had a document.
 */
import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { EditorSkeleton } from '../editor/EditorSkeleton';
import { useSitesPaths } from '../SitesContext';

import { useSitePosts } from './blogApi';

export function ArticleRoute({
  siteId,
  postId,
  children,
}: {
  siteId: string;
  postId: string;
  children: ReactNode;
}) {
  const paths = useSitesPaths();
  const { search } = useLocation();
  // The list, not the article: it answers also while the text cannot be read.
  const { data, isLoading } = useSitePosts(siteId);
  const documentId = data?.posts.find((post) => post.id === postId)?.documentId;

  if (documentId) {
    const query = search.slice(1);
    const target = paths.articleDocument(documentId);
    return <Navigate to={query ? `${target}&${query}` : target} replace />;
  }
  if (isLoading) return <EditorSkeleton label="Artikel wird geöffnet" />;
  return children;
}
