import { Button } from '@gruenerator/ui';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ArticleRoute } from '../blog/ArticleRoute';
import { LoadErrorState } from '../components/common/LoadErrorState';
import { EditorSkeleton } from '../editor/EditorSkeleton';
import { SiteEditor } from '../editor/SiteEditor';
import { CurrentSiteProvider, useSiteByHandle } from '../hooks/useSite';
import { useSitesPaths } from '../SitesContext';

import { useBackToOverview } from './useBackToOverview';

interface EditPageProps {
  /** The address (or id) from the URL `/sites/<handle>`. */
  handle: string;
  /**
   * Back leaves Sites instead of going to the overview: in the app's WebView the overview is
   * the app's own screen, so back asks the host to close. `null`: no back button, the host
   * closes the editor itself (a tab of the desktop app).
   */
  onExit?: (() => void) | null;
  /** The site's title once it is loaded, for the window or tab around the editor. */
  onTitle?: (title: string) => void;
  /** `/sites/<handle>/blog[/<postId>]`: the article list, or one article. */
  blog?: { postId: string | null } | null;
}

export function EditPage({ handle, onExit, onTitle, blog = null }: EditPageProps) {
  const { site, role, group, publicOrigin, locale, isLoading, error, refetch } =
    useSiteByHandle(handle);
  const navigate = useNavigate();
  const routeState: unknown = useLocation().state;
  const paths = useSitesPaths();
  const backToOverview = useBackToOverview();
  const back = onExit === null ? undefined : (onExit ?? backToOverview);

  const title = site?.site_title;
  useEffect(() => {
    if (title) onTitle?.(title);
  }, [title, onTitle]);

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
        <Button onClick={onExit ?? (() => void navigate(paths.overview))}>
          Zu deinen Websites
        </Button>
      </div>
    );
  }

  const editor = (
    <CurrentSiteProvider value={{ site, role, group, public_origin: publicOrigin, locale }}>
      <SiteEditor key={site.id} site={site} role={role} group={group} onBack={back} blog={blog} />
    </CurrentSiteProvider>
  );
  return blog?.postId ? (
    <ArticleRoute siteId={site.id} postId={blog.postId}>
      {editor}
    </ArticleRoute>
  ) : (
    editor
  );
}
