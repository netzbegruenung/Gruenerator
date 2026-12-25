import { Suspense, lazy, Component, type ReactNode } from 'react';

import { useTrafficLights } from '../../../features/desktop/hooks/useTrafficLights';
import { useWindowDrag } from '../../../features/desktop/hooks/useWindowDrag';
import { cn } from '../../../utils/cn';
import { getDesktopOS, isDesktopApp } from '../../../utils/platform';
import { minimizeWindow, toggleMaximizeWindow, closeWindow } from '../../../utils/tauriWindow';
import SidebarToggle from '../SidebarToggle';

const TabBar = lazy(() => import('../DesktopTabs/TabBar').catch(() => ({ default: () => null })));

interface TabBarErrorBoundaryProps {
  children: ReactNode;
}

interface TabBarErrorBoundaryState {
  hasError: boolean;
}

class TabBarErrorBoundary extends Component<TabBarErrorBoundaryProps, TabBarErrorBoundaryState> {
  state: TabBarErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[TabBar] Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

/**
 * Windows caption controls (minimize, maximize, close) following the
 * Windows 11 layout: equal-width buttons docked top-right, close turns red on hover.
 * On macOS and Linux these are intentionally not rendered — the window keeps its
 * native controls (macOS traffic lights via `titleBarStyle: "Overlay"`, Linux
 * window-manager buttons in the layout the desktop environment configures).
 */
const CaptionControls = () => (
  <div className="flex items-center h-full">
    <button
      className="titlebar-controls w-[46px] h-full flex items-center justify-center bg-transparent border-none text-grey-500 dark:text-grey-400 cursor-pointer transition-colors duration-150 hover:bg-grey-100 hover:text-grey-700 dark:hover:bg-grey-700 dark:hover:text-grey-200 [&_svg]:w-2.5 [&_svg]:h-2.5"
      onClick={() => void minimizeWindow()}
      aria-label="Minimieren"
    >
      <svg width="10" height="1" viewBox="0 0 10 1">
        <rect width="10" height="1" fill="currentColor" />
      </svg>
    </button>
    <button
      className="titlebar-controls w-[46px] h-full flex items-center justify-center bg-transparent border-none text-grey-500 dark:text-grey-400 cursor-pointer transition-colors duration-150 hover:bg-grey-100 hover:text-grey-700 dark:hover:bg-grey-700 dark:hover:text-grey-200 [&_svg]:w-2.5 [&_svg]:h-2.5"
      onClick={() => void toggleMaximizeWindow()}
      aria-label="Maximieren"
    >
      <svg width="10" height="10" viewBox="0 0 10 10">
        <rect width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>
    </button>
    <button
      className="titlebar-controls w-[46px] h-full flex items-center justify-center bg-transparent border-none text-grey-500 dark:text-grey-400 cursor-pointer transition-colors duration-150 hover:bg-[#c42b1c] hover:text-white [&_svg]:w-2.5 [&_svg]:h-2.5"
      onClick={() => void closeWindow()}
      aria-label="Schließen"
    >
      <svg width="10" height="10" viewBox="0 0 10 10">
        <line x1="0" y1="0" x2="10" y2="10" stroke="currentColor" strokeWidth="1.2" />
        <line x1="10" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    </button>
  </div>
);

interface DesktopTitlebarProps {
  /** Whether there are tabs to show; without them only Windows draws its caption controls. */
  tabs?: boolean;
  /** The sidebar runs up to the window's top edge, the tabs sit beside it. Without it, the
   *  bar carries the button that opens it. */
  besideSidebar?: boolean;
}

/** The app's own top edge: tabs above the page, and dragging, since the window has no title bar
 *  of its own on macOS (traffic lights only) and Windows (frameless). */
const DesktopTitlebar = ({ tabs = false, besideSidebar = false }: DesktopTitlebarProps) => {
  useWindowDrag();
  const trafficLights = useTrafficLights();
  if (!isDesktopApp()) return null;

  const os = getDesktopOS();
  return (
    <>
      {tabs && (
        <div
          className={cn(
            'fixed top-0 right-0 z-[1000] flex h-[var(--titlebar-height)] items-center border-b border-border pr-2 select-none',
            // Beside the rail the page scrolls beneath the tabs: glass, so both stay readable.
            besideSidebar
              ? 'left-[var(--desktop-rail-width)] bg-background/25 pl-2 backdrop-blur-xl'
              : trafficLights
                ? 'left-0 gap-1 pl-[84px]'
                : 'left-0 gap-1 pl-2',
            os === 'windows' && 'pr-[146px]'
          )}
        >
          {!besideSidebar && <SidebarToggle variant="ghost" />}
          <TabBarErrorBoundary>
            <Suspense fallback={null}>
              <TabBar />
            </Suspense>
          </TabBarErrorBoundary>
        </div>
      )}
      {/* Above dialogs, so the window stays closable. */}
      {os === 'windows' && (
        <div className="fixed top-0 right-0 z-[9999] h-10">
          <CaptionControls />
        </div>
      )}
    </>
  );
};

export default DesktopTitlebar;
