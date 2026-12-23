import { Announcer, Toaster, toast, TooltipProvider } from '@gruenerator/ui';
import * as Sentry from '@sentry/react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, useEffect, useRef, Suspense } from 'react';
import {
  BrowserRouter as Router,
  Routes as RouterRoutes,
  Route,
  matchPath,
  useLocation,
} from 'react-router-dom';

import './App.css';
import { GlobalBridges } from './components/common/Layout/GlobalBridges';
import SuspenseWrapper from './components/common/SuspenseWrapper';
import ErrorBoundary from './components/ErrorBoundary';
import useAccessibility from './components/hooks/useAccessibility';
import useDarkMode from './components/hooks/useDarkMode';
import AuthBootstrap from './components/routing/AuthBootstrap';
import AuthSplash from './components/routing/AuthSplash';
import HomeRedirect from './components/routing/HomeRedirect';
import LegacyGeneratorRedirect from './components/routing/LegacyGeneratorRedirect';
import RequireAuth from './components/routing/RequireAuth';
import RouteComponent from './components/routing/RouteComponent';
import { useScrollRestoration } from './components/utils/commonFunctions';
import { shouldRetryQuery } from './components/utils/queryRetry';
import ScrollToTop from './components/utils/ScrollToTop';
import { toastApiError } from './components/utils/toastError';
import { routes } from './config/routes';
import { seedRestoredSession } from './features/auth/restoredSession';
import { useFirstRun } from './features/desktop/hooks/useFirstRun';
import SettingsDialogHost from './features/settings/SettingsDialogHost';
import { authStatusQueryOptions } from './hooks/useAuth';
import { useHydrateUserProfile } from './hooks/useHydrateUserProfile';
import { startServerRestartNotice } from './lib/serverRestartNotice';
import { GlobalChatProvider } from './providers/GlobalChatProvider';
import { type User, useAuthStore } from './stores/authStore';
import { cleanupDesktopAuth, type DesktopUser, initDesktopAuth } from './utils/desktopAuth';
import { isDesktopApp, isEmbedded, isInlineEmbed } from './utils/platform';
import { setWindowTheme } from './utils/tauriWindow';

import type React from 'react';

// Names pageload/navigation transactions by route template (see index.tsx).
const Routes = Sentry.withSentryReactRouterV7Routing(RouterRoutes);

function UserProfileHydrationBridge() {
  useHydrateUserProfile();
  return null;
}

const DesktopTabsSync = lazy(() => import('./features/desktop/components/DesktopTabsSync'));

// Lazy-load FirstRunWizard (desktop-only component)
const FirstRunWizard = lazy(() =>
  import('./features/desktop/components/FirstRunWizard').then((m) => ({
    default: m.FirstRunWizard,
  }))
);

// Dev only: the constant folds to `false` in production, so the import() is dead code.
const ReactQueryDevtools = import.meta.env.DEV
  ? lazy(() =>
      import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools }))
    )
  : () => null;

// PopupNutzungsbedingungen moved to inline HTML in index.html — see the
// `terms-banner` block there. It was the LCP element on / for fresh
// visitors and waited for the React boot to paint; inline removes that
// dependency entirely. The same `termsAccepted` localStorage key gates both.
const PopupWartung = lazy(() => import('./components/Popups/popup_wartung'));
// Art.-9-Einwilligung vor der ersten KI-Nutzung. Lazy, weil abgemeldete
// Besucher*innen ihn nie sehen und er nach der Zustimmung nie wieder rendert.
const AiConsentGate = lazy(() => import('./features/auth/components/AiConsentGate'));
const LocaleGate = lazy(() => import('./features/auth/components/LocaleGate'));
// const CustomGrueneratorenPopup = lazy(() => import('./components/Popups/popup_custom_grueneratoren'));
// const PopupAustriaLaunch = lazy(() => import('./components/Popups/popup_austria_launch'));

// QueryClient Instanz erstellen
const queryClient = new QueryClient({
  // Global error surfacing: every failed query/mutation toasts via the shared
  // German error-message dictionary, unless the caller sets `meta: { silent: true }`.
  // Background prefetches with working fallbacks should opt out; user-initiated
  // queries and all mutations should let the toast fire — except unclassified
  // query errors, which `toastApiError`'s `source: 'query'` skips regardless
  // of `meta.silent` (nothing specific to show, and it's not a write the user
  // is waiting on). Mutations always get feedback, see `mutationFallbackErrorMessage`.
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.meta?.silent === true) return;
      toastApiError(error, { source: 'query' });
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.meta?.silent === true) return;
      toastApiError(error, { source: 'mutation' });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 Minuten Cache
      gcTime: 15 * 60 * 1000, // Keep data in cache for 15 minutes (was cacheTime)
      refetchOnWindowFocus: false, // Verhindert unnötige Neuladungen
      refetchOnReconnect: 'always', // Nur bei Reconnect neu laden
      retry: shouldRetryQuery,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // Exponential backoff
    },
  },
});

// Make queryClient globally available for cache invalidation
if (typeof window !== 'undefined') {
  window.queryClient = queryClient;
}

startServerRestartNotice(queryClient);

// Direktaufruf des Canvas-Editors: Route-Chunk und Dokument parallel zum
// Auth-Bootstrap laden, statt erst wenn das Routing die Seite gemountet hat.
const directCanvasId = window.location.pathname.match(/^\/studio\/canvas\/([^/]+)/)?.[1];
if (directCanvasId) {
  void import('./features/image-studio/canvasQuery').then(({ prefetchCanvasEditor }) =>
    prefetchCanvasEditor(queryClient, directCanvasId)
  );
}

// The same for a document: every open in the app is a direct visit.
const directDocumentId = window.location.pathname.match(/^\/office\/([^/]+)/)?.[1];
if (directDocumentId) {
  void import('./features/docs/docQuery').then(({ prefetchOfficeDocument }) =>
    prefetchOfficeDocument(queryClient, directDocumentId)
  );
}

// Umami SPA Page View Tracking
const RouteLogger = () => {
  const location = useLocation();
  useEffect(() => {
    if (window.umami) {
      window.umami.track((props) => ({
        ...props,
        url: window.location.href,
        title: document.title,
      }));
    }
  }, [location]);
  return null;
};

// WCAG 2.4.2: titles come from the route registry. A title a page set itself
// (useDocumentTitle) is left alone: we only overwrite what we wrote last.
const DEFAULT_TITLE = 'Grünerator - Grüne KI';
const RouteTitle = () => {
  const { pathname } = useLocation();
  const applied = useRef<string | null>(null);
  useEffect(() => {
    const match = routes.find((r) => r.path !== '*' && matchPath(r.path, pathname));
    const next = match?.title ? `${match.title} – Grünerator` : DEFAULT_TITLE;
    if (applied.current === null || document.title === applied.current) {
      document.title = next;
      applied.current = next;
    }
  }, [pathname]);
  return null;
};

function App() {
  useScrollRestoration();
  useAccessibility();
  const [darkMode, toggleDarkMode, themePreference] = useDarkMode();
  const { isFirstRun, completeFirstRun } = useFirstRun();
  const setAuthState = useAuthStore((s) => s.setAuthState);
  const reduceMotion = useAuthStore((s) => s.user?.reduce_motion ?? false);
  const reduceTransparency = useAuthStore((s) => s.user?.reduce_transparency ?? false);

  // Mirror the profile's a11y preferences onto <html>, next to data-theme from
  // useDarkMode — accessibility.css keys its global guards off these attributes.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-reduce-motion', String(reduceMotion));
    root.setAttribute('data-reduce-transparency', String(reduceTransparency));
  }, [reduceMotion, reduceTransparency]);

  // The window's own material and traffic lights follow the theme chosen in the app.
  useEffect(() => {
    void setWindowTheme(themePreference);
  }, [themePreference]);

  // Desktop (Tauri) OAuth callback: register the deep-link listener once on
  // startup so the gruenerator://auth/callback round-trip actually completes.
  // Must run above the isFirstRun early-return below — the wizard renders
  // before <AuthBootstrap />, so this is the only place that covers both.
  useEffect(() => {
    if (!isDesktopApp()) return;
    void initDesktopAuth(
      (user: DesktopUser) => {
        setAuthState({ user: user as unknown as User, isAuthenticated: true });
        // The route guards read the query, not the store: without this the app
        // would stay on /login after coming back from the browser.
        void queryClient.invalidateQueries({ queryKey: authStatusQueryOptions.queryKey });
        completeFirstRun();
      },
      (user: DesktopUser) => {
        seedRestoredSession(queryClient, user);
        completeFirstRun();
      },
      (error: string) => {
        toast.error(`Anmeldung fehlgeschlagen: ${error}`);
      }
    );
    return () => cleanupDesktopAuth();
  }, [setAuthState, completeFirstRun]);

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
  }, []);

  // Maintenance mode blocks entire app (off by default, set VITE_MAINTENANCE_MODE=true to enable)
  const isMaintenanceMode = import.meta.env.VITE_MAINTENANCE_MODE === 'true';

  if (isMaintenanceMode) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<AuthSplash />}>
          <PopupWartung />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isFirstRun) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<AuthSplash />}>
          <FirstRunWizard onComplete={completeFirstRun} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <UserProfileHydrationBridge />
        <Toaster richColors position="top-right" theme={darkMode ? 'dark' : 'light'} />
        <Announcer />
        <TooltipProvider>
          <Router>
            <AuthBootstrap />
            <ScrollToTop />
            <RouteLogger />
            {isDesktopApp() && !isInlineEmbed() && (
              <Suspense fallback={null}>
                <DesktopTabsSync />
              </Suspense>
            )}
            <RouteTitle />
            {/* Chat runtime mounts ONCE here (inside Router so useNavigate/
                useLocation work), wrapping all routes — not per-page in
                PageLayout, which re-mounted the runtime on every navigation
                (flickered the sidebar thread list and reset chat state). The
                ~200KB runtime chunk stays lazy: GrueneratorChatProvider only
                imports it when authenticated, so login/public pages are
                unaffected. */}
            <GlobalChatProvider>
              <GlobalBridges />
              {/* Both open over the whole page. Inside an embedded WebView the
                  user cannot reach the rest of the app to resolve them, so
                  they would strand the host on a dialog it never asked for. */}
              {!isEmbedded() && <SettingsDialogHost />}
              {!isEmbedded() && (
                <SuspenseWrapper>
                  <AiConsentGate />
                </SuspenseWrapper>
              )}
              {/* Steht bewusst nach dem Einwilligungs-Gate und prüft selbst, dass
                  die Einwilligung schon vorliegt — zwei modale Dialoge zugleich
                  wären beide nicht bedienbar. */}
              {!isEmbedded() && (
                <SuspenseWrapper>
                  <LocaleGate />
                </SuspenseWrapper>
              )}
              <SuspenseWrapper>
                {/* <PopupAustriaLaunch /> */}
                <Routes>
                  {/* Legacy redirect: /generator/:slug -> /gruenerator/:slug */}
                  <Route path="/generator/:slug" element={<LegacyGeneratorRedirect />} />

                  {/*
                Single auth model: auth-required is the default. A route opts
                out by setting `public: true` in routes.ts. The marketing
                startpage at `/` additionally redirects authenticated users
                to `/start` bzw. `/workplace` via <HomeRedirect>.
              */}
                  {routes.map(({ path, layoutMode, public: isPublic }) => {
                    const routeElement = (
                      <RouteComponent
                        path={path}
                        darkMode={darkMode}
                        toggleDarkMode={toggleDarkMode}
                        layoutMode={layoutMode}
                      />
                    );

                    let element: React.ReactNode;
                    if (path === '/' || path === '/startseite') {
                      // Public but with a logged-in-redirect to /workplace.
                      element = <HomeRedirect>{routeElement}</HomeRedirect>;
                    } else if (isPublic) {
                      element = routeElement;
                    } else {
                      // Wrap with RequireAuth via an index-route pattern so the
                      // guard renders <Outlet /> on success.
                      element = null;
                    }

                    if (element === null) {
                      return (
                        <Route key={path} element={<RequireAuth />}>
                          <Route path={path} element={routeElement} />
                        </Route>
                      );
                    }

                    return <Route key={path} path={path} element={element} />;
                  })}
                </Routes>
              </SuspenseWrapper>
            </GlobalChatProvider>
          </Router>
        </TooltipProvider>
        {import.meta.env.DEV && (
          <Suspense fallback={null}>
            <ReactQueryDevtools initialIsOpen={false} />
          </Suspense>
        )}
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
