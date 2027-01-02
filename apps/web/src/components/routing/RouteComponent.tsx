import { type JSX, Suspense } from 'react';
import { useLocation } from 'react-router-dom';

import { CURRENT_PRODUCT } from '../../config/product';
import { routes } from '../../config/routes';
import { isEmbedded } from '../../utils/platform';
import PageLayout from '../common/Layout/PageLayout';
import AppProviders from '../common/Providers/AppProviders';
import { type PreloadableComponent, useRouteCache } from '../hooks/useRouteCache';

import HeroSplash from './HeroSplash';
import HomeRedirect from './HomeRedirect';
import RequireAuth from './RequireAuth';

import type { LayoutMode } from '../../config/routes';

interface RouteComponentProps {
  path: string;
  darkMode: boolean;
  toggleDarkMode: () => void;
  layoutMode?: LayoutMode;
}

interface RouteConfig {
  path: string;
  component: React.LazyExoticComponent<React.ComponentType<unknown>>;
  withSharepic?: boolean;
  withForm?: boolean;
  public?: boolean;
  fallback?: React.ReactNode;
}

const RouteComponent = ({
  path,
  darkMode,
  toggleDarkMode,
  layoutMode,
}: RouteComponentProps): JSX.Element | null => {
  const location = useLocation();

  const route = (routes as RouteConfig[]).find((r) => r.path === path);

  // Call hook unconditionally (Rules of Hooks)
  const CachedComponent = useRouteCache(
    (route?.component ?? null) as unknown as PreloadableComponent
  );

  if (!route) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Keine Route gefunden für:', path);
    }
    return null;
  }

  // Überprüfen, ob es sich um die CollabEditor-Route handelt
  // Der genaue Pfadstring muss mit dem in routes.js übereinstimmen
  const ComponentToRender =
    route.path === '/editor/collab/:documentId'
      ? route.component // Bypassing useRouteCache for CollabEditorPage
      : (CachedComponent ?? route.component);

  const isPublic = route.public === true;

  const page = (
    <AppProviders
      pathname={location.pathname}
      withSharepic={route.withSharepic}
      withForm={route.withForm}
    >
      <PageLayout
        darkMode={darkMode}
        toggleDarkMode={toggleDarkMode}
        // In an embedded host the route's own layout mode is irrelevant — the
        // host supplies the chrome. `noChrome` is the only mode that renders
        // nothing but the page; `immersive` still mounts the sidebar.
        layoutMode={isEmbedded() ? 'noChrome' : layoutMode}
        // The layout outlives the page. A fresh <main> between public and protected
        // routes starts at the top and shows the route's own Suspense fallback.
        mainKey={isPublic ? 'public' : 'protected'}
      >
        <Suspense fallback={route.fallback ?? <HeroSplash fallback={<div />} />}>
          <ComponentToRender key={path} darkMode={darkMode} />
        </Suspense>
      </PageLayout>
    </AppProviders>
  );

  // The marketing startpage: public, but members are sent on to their start page.
  if (CURRENT_PRODUCT.id === 'gruenerator' && (path === '/' || path === '/startseite'))
    return <HomeRedirect>{page}</HomeRedirect>;

  return <RequireAuth isPublic={isPublic}>{page}</RequireAuth>;
};

export default RouteComponent;
