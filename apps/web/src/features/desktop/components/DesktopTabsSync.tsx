import { DOKU_URL } from '@gruenerator/shared/links';
import { type ComponentType, useEffect, useState } from 'react';
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router-dom';

import { contentTabId, useDesktopTabsStore } from '../../../stores/desktopTabsStore';
import { getPublicAppOrigin } from '../../../utils/platform';
import { useDocSessionsStore } from '../../docs/docSessions';

/**
 * The in-app route of a link that asks for a new browser tab, or null when it leads elsewhere.
 * There is no browser tab in the desktop app: without this such a link does nothing there
 * (macOS) or opens the bundled page in the browser (Windows).
 */
export function internalRoute(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  // The deck's print view needs a window of its own.
  if (url.searchParams.has('print-pdf')) return null;
  const route = url.pathname + url.search + url.hash;
  if (url.origin === DOKU_URL) return `/doku${route}`;
  if (url.host === window.location.host && url.protocol === window.location.protocol) {
    const isFileOrApi = url.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(url.pathname);
    return isFileOrApi ? null : route;
  }
  return url.origin === getPublicAppOrigin() && contentTabId(url.pathname) ? route : null;
}

/** Keeps the desktop app's tabs in step with the router. Mounted once, inside the router. */
export default function DesktopTabsSync() {
  const { pathname, search, hash } = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const hasDocSessions = useDocSessionsStore((state) => state.sessions.length > 0);
  const [DocSessionHost, setDocSessionHost] = useState<ComponentType | null>(null);

  // Brings the collaboration code along, which the app's start does without. Not `lazy`: the
  // page's own Suspense fallback has just gone, and React holds back the next reveal for
  // 300 ms, which would delay the connection of the first document by as much.
  useEffect(() => {
    if (!hasDocSessions || DocSessionHost) return;
    void import('../../docs/DocSessionHost')
      .then((module) => setDocSessionHost(() => module.default))
      .catch(console.error);
  }, [hasDocSessions, DocSessionHost]);

  useEffect(() => {
    const { visit, reset } = useDesktopTabsStore.getState();
    // The next person signing in does not see what the last one had open.
    if (pathname === '/login') reset();
    else visit(pathname, search + hash, navigationType === NavigationType.Replace);
  }, [pathname, search, hash, navigationType]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[target="_blank"][href]');
      if (!link || link.hasAttribute('download')) return;
      const route = internalRoute(link.href);
      if (route === null) return;
      event.preventDefault();
      void navigate(route);
    };
    const nativeOpen = window.open;
    window.open = (url, target, features) => {
      const route = url && target === '_blank' ? internalRoute(String(url)) : null;
      if (route === null) return nativeOpen.call(window, url, target, features);
      void navigate(route);
      return null;
    };
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      window.open = nativeOpen;
    };
  }, [navigate]);

  return hasDocSessions && DocSessionHost ? <DocSessionHost /> : null;
}
