import {
  type CSSProperties,
  type JSX,
  useEffect,
  Suspense,
  lazy,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';

import { contentTabId, useDesktopTabsStore } from '../../../stores/desktopTabsStore';
import useSidebarStore from '../../../stores/sidebarStore';
import {
  hasDesktopTitlebar,
  isDesktopApp,
  isInlineEmbed,
  isMacDesktop,
} from '../../../utils/platform';
import { Sidebar } from '../../layout/Sidebar';
import SidebarToggle from '../../layout/SidebarToggle';

import type { LayoutMode } from '../../../config/routes';

import { cn } from '@/utils/cn';
import { isWorkplaceSurface } from '@/utils/startpage';

const Footer = lazy(() => import('../../layout/Footer/Footer'));

const DesktopTitlebar = lazy(() => import('../../layout/DesktopTitlebar/DesktopTitlebar'));
const UpdateNotification = lazy(
  () => import('../../desktop/UpdateNotification/UpdateNotification')
);

const NO_TITLEBAR_STYLE = { '--titlebar-height': '0px' } as CSSProperties;

interface PageLayoutProps {
  children: ReactNode;
  darkMode: boolean;
  toggleDarkMode: () => void;
  layoutMode?: LayoutMode;
  /** A new key remounts `<main>` with its scroll position, and nothing around it. */
  mainKey?: string;
}

const PageLayout = ({
  children,
  darkMode,
  toggleDarkMode,
  layoutMode = 'default',
  mainKey,
}: PageLayoutProps): JSX.Element => {
  const [showFooter, setShowFooter] = useState(false);
  const sidebarOpen = useSidebarStore((state) => state.isOpen);
  const sidebarExpanded = useSidebarStore((state) => state.isOpen || state.forceExpanded);
  const hideAppSidebar = useSidebarStore((state) => state.hideAppSidebar);
  const hideAppHeader = useSidebarStore((state) => state.hideAppHeader);
  const { pathname } = useLocation();
  const isHomePage = pathname === '/';
  // „Next“ is a night sky in both modes, with the sidebar in the dark as well. The
  // person's own setting on <html> stays as it is.
  const nightProps = pathname === '/next' ? { 'data-theme': 'dark' } : undefined;
  const hasTabs = useDesktopTabsStore((state) => state.tabs.length > 0);

  useEffect(() => {
    const footerTimeout = setTimeout(() => {
      setShowFooter(true);
    }, 1000);

    return () => clearTimeout(footerTimeout);
  }, []);

  if (layoutMode === 'noChrome') {
    return (
      <main key={mainKey} id="main-content" className="min-h-dvh">
        {children}
      </main>
    );
  }

  // The chat's docked preview iframe shows a bare page, like on the web.
  if (isDesktopApp() && !isInlineEmbed()) {
    const inContentTab = contentTabId(pathname) !== null;
    // From the path, not only the store: the store follows one render later.
    const showTabs = hasTabs || inContentTab;
    // A content tab is only the editor, until someone opens the sidebar from the tab bar.
    const railHidden = inContentTab && !sidebarExpanded;
    return (
      <div
        {...nightProps}
        className={cn(
          nightProps && 'app-night',
          'desktop-layout',
          isMacDesktop() && 'desktop-vibrancy',
          sidebarExpanded && 'sidebar-open',
          railHidden && 'rail-hidden'
        )}
        style={hasDesktopTitlebar(showTabs) ? undefined : NO_TITLEBAR_STYLE}
      >
        <Suspense fallback={null}>
          <DesktopTitlebar tabs={showTabs} besideSidebar={!railHidden} />
        </Suspense>
        <Suspense fallback={null}>
          <UpdateNotification />
        </Suspense>
        {/* Chat runtime (GlobalChatProvider) + GlobalBridges are mounted once
            at the app root (App.tsx), wrapping all routes — not here, which
            would re-mount on every navigation. */}
        <div className="desktop-content-area">
          {/* Hidden, the sidebar stays mounted for ⌘K. */}
          <Sidebar isDesktop railHidden={railHidden} />
          <main
            key={mainKey}
            id="main-content"
            className={cn(
              'ml-[var(--desktop-rail-width)] min-w-0 flex-1',
              inContentTab
                ? 'relative h-[var(--editor-height)] overflow-y-auto'
                : 'desktop-rail-main min-h-[var(--editor-height)] flex flex-col items-stretch'
            )}
          >
            {children}
          </main>
        </div>
      </div>
    );
  }

  const isImmersive = layoutMode === 'immersive';
  const isRail = layoutMode === 'rail';
  const isSidebarOnly = layoutMode === 'sidebarOnly' || isRail || hideAppHeader;
  const hideHeader = isImmersive || isSidebarOnly;

  // Ab `md` trägt die Sidebar ihren eigenen Umschalter (Logo in der Kopfzeile).
  // Der schwebende bleibt nur dort, wo die Leiste ausgeblendet und zu ist —
  // sonst gäbe es nichts zum Anklicken.
  const sidebarRailHidden = hideAppSidebar || isImmersive;
  const floatingToggleClass = cn(
    'pointer-events-auto',
    !(sidebarRailHidden && !sidebarOpen) && 'md:hidden'
  );

  const layoutClasses = [
    'app-layout',
    sidebarOpen ? 'sidebar-open' : '',
    hideAppSidebar || isImmersive ? 'sidebar-hidden' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const mainClasses = cn(
    'relative flex-1',
    layoutMode === 'fullscreen' && 'mt-0 min-h-0 overflow-hidden',
    layoutMode === 'immersive' && 'mt-0 min-h-0 overflow-y-auto',
    (layoutMode === 'sidebarOnly' || isSidebarOnly) && 'mt-0 min-h-0',
    layoutMode === 'default' && !isSidebarOnly && 'mt-lg'
  );

  const appContentClasses = cn(
    'app-content',
    layoutMode === 'fullscreen' && 'flex flex-col h-dvh pt-12',
    layoutMode === 'immersive' && 'flex flex-col h-dvh',
    (layoutMode === 'sidebarOnly' || isSidebarOnly) && 'flex flex-col h-dvh'
  );

  const showPageFooter = showFooter && isHomePage && layoutMode === 'default';

  // GlobalChatProvider + GlobalBridges are mounted once at the app root
  // (App.tsx) wrapping all routes — not per-page here.
  return (
    <div {...nightProps} className={cn(layoutClasses, nightProps && 'app-night')}>
      {!hideHeader ? (
        <header className="fixed top-0 left-0 right-0 z-[1002] flex items-center px-2.5 h-12 pointer-events-none">
          <div className={cn(floatingToggleClass, 'flex items-center gap-0')}>
            <SidebarToggle />
            {sidebarOpen && (
              <>
                <img
                  src="/images/gruenerator_logo_gruen.svg"
                  alt="Grünerator"
                  className="h-7 w-auto shrink-0 dark:hidden"
                />
                <img
                  src="/images/gruenerator_logo_weiss.svg"
                  alt="Grünerator"
                  aria-hidden="true"
                  className="hidden h-7 w-auto shrink-0 dark:block"
                />
              </>
            )}
          </div>
        </header>
      ) : isSidebarOnly && !isRail ? (
        <div className="fixed top-0 left-0 z-[1002] px-2.5 h-12 flex items-center pointer-events-none">
          <div className={floatingToggleClass}>
            <SidebarToggle variant={isWorkplaceSurface(pathname) ? 'ghost' : 'default'} />
          </div>
        </div>
      ) : null}
      <Sidebar railHidden={sidebarRailHidden} />
      <div className={appContentClasses}>
        <main key={mainKey} id="main-content" className={mainClasses}>
          {children}
        </main>
        {showPageFooter && (
          <Suspense fallback={<div style={{ height: '80px' }} />}>
            <Footer />
          </Suspense>
        )}
      </div>
    </div>
  );
};

export default PageLayout;
