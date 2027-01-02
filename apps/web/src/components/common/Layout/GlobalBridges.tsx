import { lazy, Suspense, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '../../../config/product';
import { useDesktopMenu } from '../../../hooks/useDesktopMenu';
import { useNotificationSSE } from '../../../hooks/useNotificationSSE';
import { useAuthStore } from '../../../stores/authStore';
import { firstScreen } from '../../../utils/firstScreen';
import { isEmbedded, isInlineEmbed } from '../../../utils/platform';

// Lazy: das Widget zieht @dnd-kit (Launcher) und rendert nur für angemeldete Personen
// mit aktivem Knopf — es gehört nicht in den Entry.
const FeedbackWidget = lazy(() =>
  firstScreen.then(() => import('../../../features/feedback/FeedbackWidget'))
);

export function GlobalBridges() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const feedbackButton = useAuthStore((s) => s.user?.feedback_button ?? 'text');
  const { pathname } = useLocation();
  // The start page keeps its bottom edge for the composer; the launcher would sit
  // on top of it and of the „Neu erstellen" plus.
  const onStartPage =
    pathname === '/' ||
    pathname === '/start' ||
    pathname.startsWith('/start/') ||
    // Other products start in the chat, whose bottom edge is the composer too.
    (!IS_GRUENERATOR && pathname === CURRENT_PRODUCT.homePath);
  // Wrapped is a full-screen story whose bottom edge holds its own navigation.
  const onWrapped = pathname === '/wrapped' || pathname.startsWith('/wrapped/');
  // The site editor (with its blog) holds its own tools at the edges: the
  // page bar over the preview, the chat's composer, the bar over the keyboard. Support sits in
  // its settings (Einstellungen › Hilfe).
  const inSiteEditor = /^\/sites\/(?!erstellen(?:\/|$))[^/]+/.test(pathname);

  // The project page is full of widgets down to its bottom edge (on phones the composer
  // sits there); Support is in the account menu.
  const onProjectPage = /^\/projekte\/[^/]+\/?$/.test(pathname);
  // On phones a meeting has its chat at the bottom edge, recording, review and
  // Terminumfragen their buttons.
  const onMeetingPage = /^\/(?:meetings|termine)\/./.test(pathname);
  // The KI-Schnitt fills the page down to its field for changes; Support is in the account menu.
  const onKiSchnitt = /^\/studio\/ki-schnitt(?:\/|$)/.test(pathname);

  useDesktopMenu();

  useNotificationSSE(
    useCallback((data: { title?: string; body?: string }) => {
      // Embedded hosts have their own notification surface; a toast over a
      // pinned WebView is noise the user cannot act on.
      if (isEmbedded()) return;
      if (data.title) {
        void import('sonner').then(({ toast }) =>
          toast(data.title, { description: data.body || undefined })
        );
      }
    }, [])
  );

  // The floating launcher is draggable and sits over the embedded page. In the
  // chat's artifact panel the outer page already shows its own launcher.
  if (isEmbedded() || isInlineEmbed()) return null;

  if (!isAuthenticated) return null;

  // „Aus" hides only the floating button: Support stays reachable from
  // the account menu, the settings and from a reply notification (`?support=1`).
  return (
    <Suspense fallback={null}>
      <FeedbackWidget
        variant={feedbackButton === 'off' ? 'text' : feedbackButton}
        showLauncher={
          feedbackButton !== 'off' &&
          !onStartPage &&
          !onWrapped &&
          !inSiteEditor &&
          !onProjectPage &&
          !onMeetingPage &&
          !onKiSchnitt
        }
      />
    </Suspense>
  );
}
