import { announce } from '@gruenerator/ui';
import {
  useRef,
  useState,
  useCallback,
  useEffect,
  Component,
  type ErrorInfo,
  type ReactNode,
} from 'react';

import { useDesktopTabsStore } from '../../../stores/desktopTabsStore';

import Tab from './Tab';

import type React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

class TabBarErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[TabBar] Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="tab-bar-container flex-1 flex items-center h-full min-w-0 overflow-hidden mr-3 gap-1" />
      );
    }
    return this.props.children;
  }
}

const TabBarContent: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { tabs, activeTabId, reorderTabs } = useDesktopTabsStore();
  const [draggedTabId, setDraggedTab] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  // Moving a tab re-orders the DOM, which can drop focus from the moved tab.
  const refocusTabId = useRef<string | null>(null);

  useEffect(() => {
    const id = refocusTabId.current;
    if (!id) return;
    refocusTabId.current = null;
    containerRef.current?.querySelector<HTMLElement>(`[data-tab-id="${id}"]`)?.focus();
  }, [tabs]);

  /** The non-drag way to reorder (WCAG 2.5.7): keyboard and context menu use it. */
  const moveTab = useCallback(
    (index: number, step: -1 | 1, { refocus }: { refocus: boolean }) => {
      const target = index + step;
      const moved = tabs[index];
      if (!moved || target < 0 || target >= tabs.length) return;
      if (refocus) refocusTabId.current = moved.id;
      reorderTabs(index, target);
      announce(`„${moved.title}“ ist jetzt Tab ${target + 1} von ${tabs.length}.`);
    },
    [tabs, reorderTabs]
  );

  // Tab pattern: one tab in the Tab sequence, arrows/Home/End move focus,
  // Enter/Space activates (manual activation, because activating navigates).
  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const tabEls = Array.from(
        containerRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []
      );
      const index = tabEls.indexOf(e.currentTarget);
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step !== 0 && e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        moveTab(index, step, { refocus: true });
        return;
      }

      let next: number | null = null;
      if (step !== 0) next = (index + step + tabEls.length) % tabEls.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabEls.length - 1;
      if (next === null) return;
      e.preventDefault();
      tabEls[next]?.focus();
    },
    [moveTab]
  );

  const handleDragStart = useCallback(
    (e: React.DragEvent, tabId: string, index: number) => {
      setDraggedTab(tabId);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', index.toString());

      if (e.currentTarget instanceof HTMLElement) {
        e.currentTarget.style.opacity = '0.5';
      }
    },
    [setDraggedTab]
  );

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIndex(index);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, toIndex: number) => {
      e.preventDefault();
      const fromIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);

      if (!isNaN(fromIndex) && fromIndex !== toIndex) {
        reorderTabs(fromIndex, toIndex);
      }

      setDragOverIndex(null);
      setDraggedTab(null);
    },
    [reorderTabs, setDraggedTab]
  );

  const handleDragEnd = useCallback(() => {
    setDragOverIndex(null);
    setDraggedTab(null);
  }, [setDraggedTab]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (scrollRef.current) {
      e.preventDefault();
      scrollRef.current.scrollLeft += e.deltaY;
    }
  }, []);

  return (
    <div
      className="tab-bar-container flex-1 flex items-center h-full min-w-0 overflow-hidden mr-3 gap-1"
      ref={containerRef}
      role="tablist"
      aria-label="Offene Tabs"
    >
      <div
        className="flex-1 flex items-center h-full overflow-x-auto overflow-y-hidden p-0 scrollbar-none"
        ref={scrollRef}
        onWheel={handleWheel}
      >
        <div className="flex items-center h-full gap-1">
          {tabs.map((tab, index) => (
            <Tab
              key={tab.id}
              tab={tab}
              index={index}
              count={tabs.length}
              isActive={tab.id === activeTabId}
              // Outside the contents no tab is active; the first one then takes the Tab key.
              isTabStop={activeTabId === null ? index === 0 : tab.id === activeTabId}
              isDragging={tab.id === draggedTabId}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
              onMove={(step) => moveTab(index, step, { refocus: false })}
              onNavigationKey={handleTabKeyDown}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

const TabBar: React.FC = () => (
  <TabBarErrorBoundary>
    <TabBarContent />
  </TabBarErrorBoundary>
);

export default TabBar;
