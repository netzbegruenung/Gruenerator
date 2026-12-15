import { Button } from '@gruenerator/ui';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ArticleEditorPage } from '../blog/ArticleEditorPage';
import { BlogPage } from '../blog/BlogPage';
import { LoadErrorState } from '../components/common/LoadErrorState';
import { EditorSkeleton } from '../editor/EditorSkeleton';
import { SiteEditor } from '../editor/SiteEditor';
import { CurrentSiteProvider, useSiteByHandle } from '../hooks/useSite';
import { useSitesPaths } from '../SitesContext';
import { useEditorStore } from '../stores/editorStore';

import { useBackToOverview } from './useBackToOverview';

interface EditPageProps {
  /** The address (or id) from the URL `/sites/<handle>`. */
  handle: string;
  /**
   * Back leaves Sites instead of going to the overview: in the app's WebView the overview is
   * the app's own screen, so back asks the host to close.
   */
  onExit?: () => void;
  /** `/sites/<handle>/blog[/<postId>]`: the article list, or one article. */
  blog?: { postId: string | null } | null;
}

export function EditPage({ handle, onExit, blog = null }: EditPageProps) {
  const { site, role, group, publicOrigin, locale, isLoading, error, refetch } =
    useSiteByHandle(handle);
  const navigate = useNavigate();
  const location = useLocation();
  const routeState: unknown = location.state;
  const paths = useSitesPaths();
  const backToOverview = useBackToOverview();
  const back = onExit ?? backToOverview;

  // An address change (or an id in the URL) moves the editor to the site's current address.
  const canonical = site && site.subdomain !== handle ? site.subdomain : null;
  useEffect(() => {
    if (!canonical) return;
    const target = !blog
      ? paths.site(canonical)
      : blog.postId
        ? paths.article(canonical, blog.postId)
        : paths.blog(canonical);
    void navigate(target, { replace: true, state: routeState });
  }, [blog, canonical, navigate, paths, routeState]);

  // A change asked for in the creator goes on in the chat tab. It leaves the history entry, so
  // going back and forth does not send it again.
  const chatMessage =
    typeof routeState === 'object' && routeState !== null && 'chatMessage' in routeState
      ? routeState.chatMessage
      : null;
  useEffect(() => {
    if (typeof chatMessage !== 'string' || !chatMessage) return;
    useEditorStore.getState().handOverChat(chatMessage);
    const { chatMessage: _sent, ...rest } = routeState as Record<string, unknown>;
    void navigate(location.pathname, { replace: true, state: rest });
  }, [chatMessage, navigate, location.pathname, routeState]);

  if (isLoading) return <EditorSkeleton label="Seite wird geladen" />;

  if (error) {
    return <LoadErrorState onRetry={() => void refetch()} />;
  }

  if (!site || !role || !locale) {
    return (
      <div
        role="alert"
        className="flex min-h-full flex-col items-center justify-center gap-md p-lg text-center"
      >
        <h2 className="m-0 text-lg text-foreground">Website nicht gefunden</h2>
        <p className="m-0 text-grey-600 dark:text-grey-400">
          Unter dieser Adresse hast du keine Website.
        </p>
        <Button onClick={() => void navigate(paths.overview)}>Zu deinen Websites</Button>
      </div>
    );
  }

  if (blog) {
    const props = { site, role, locale, publicOrigin };
    return (
      <CurrentSiteProvider value={{ site, role, group, public_origin: publicOrigin, locale }}>
        {blog.postId ? (
          <ArticleEditorPage {...props} postId={blog.postId} />
        ) : (
          <BlogPage {...props} />
        )}
      </CurrentSiteProvider>
    );
  }

  return (
    <CurrentSiteProvider value={{ site, role, group, public_origin: publicOrigin, locale }}>
      <SiteEditor key={site.id} site={site} role={role} group={group} onBack={back} />
    </CurrentSiteProvider>
  );
}
