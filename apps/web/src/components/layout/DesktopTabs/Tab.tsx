import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@gruenerator/ui';
import { useRef } from 'react';

import { useDesktopTabNavigation } from '../../../features/desktop/hooks/useDesktopTabNavigation';
import { type ContentTab } from '../../../stores/desktopTabsStore';
import { cn } from '../../../utils/cn';

import type React from 'react';

interface TabProps {
  tab: ContentTab;
  index: number;
  count: number;
  isActive: boolean;
  /** The one tab the Tab key reaches; arrows move on from there. */
  isTabStop: boolean;
  isDragging: boolean;
  onDragStart: (e: React.DragEvent, tabId: string, index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (e: React.DragEvent, index: number) => void;
  onDragEnd: () => void;
  /** Moves this tab one place left (-1) or right (1). */
  onMove: (step: -1 | 1) => void;
  /** Arrows, Home/End and Ctrl+Shift+Arrow, handled by the tab bar. */
  onNavigationKey: (e: React.KeyboardEvent<HTMLElement>) => void;
}

const Tab: React.FC<TabProps> = ({
  tab,
  index,
  count,
  isActive,
  isTabStop,
  isDragging,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMove,
  onNavigationKey,
}) => {
  const tabRef = useRef<HTMLDivElement>(null);
  const { openTab, closeTab } = useDesktopTabNavigation();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openTab(tab.id);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      closeTab(tab.id);
      return;
    }
    onNavigationKey(e);
  };

  const handleMiddleClick = (e: React.MouseEvent) => {
    if (e.button !== 1) return;
    e.preventDefault();
    closeTab(tab.id);
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={tabRef}
          data-tab-id={tab.id}
          className={cn(
            'desktop-tab group flex items-center gap-2 h-8 min-w-[80px] max-w-[280px] w-[200px] px-3 pl-3.5 bg-transparent border-none rounded-md cursor-pointer transition-all duration-[0.18s] ease-in-out relative select-none shrink',
            'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]',
            isActive && 'bg-black/[0.07] dark:bg-white/[0.1]',
            isDragging && 'opacity-60 scale-[0.98]'
          )}
          role="tab"
          aria-selected={isActive}
          tabIndex={isTabStop ? 0 : -1}
          aria-keyshortcuts="Delete Control+Shift+ArrowLeft Control+Shift+ArrowRight"
          draggable
          onClick={() => openTab(tab.id)}
          onKeyDown={handleKeyDown}
          onMouseDown={handleMiddleClick}
          onDragStart={(e: React.DragEvent) => onDragStart(e, tab.id, index)}
          onDragOver={(e) => {
            e.preventDefault();
            onDragOver(e, index);
          }}
          onDrop={(e) => onDrop(e, index)}
          onDragEnd={onDragEnd}
        >
          <span
            className={cn(
              'flex-1 text-[13px] font-medium text-grey-600 dark:text-grey-400 whitespace-nowrap overflow-hidden text-ellipsis min-w-0 tracking-[-0.01em]',
              isActive && 'text-foreground dark:text-grey-100 font-semibold'
            )}
          >
            {tab.title}
          </span>

          {/* Mouse only: a control inside a tab is invalid. Keyboard: Entf, ⌘W, context menu. */}
          <span
            aria-hidden="true"
            title="Schließen"
            className={cn(
              'flex items-center justify-center w-5 h-5 border-none bg-transparent rounded-md cursor-pointer opacity-0 transition-all duration-150 ease-in-out text-grey-400 dark:text-grey-500 shrink-0 p-0 -ml-1',
              'hover:bg-grey-200 hover:text-grey-700 dark:hover:bg-grey-700 dark:hover:text-grey-200 active:scale-[0.92]',
              'group-hover:opacity-100',
              isActive && 'opacity-100'
            )}
            onClick={(e) => {
              e.stopPropagation();
              closeTab(tab.id);
            }}
          >
            <svg width="10" height="10" viewBox="0 0 10 10">
              <line
                x1="1"
                y1="1"
                x2="9"
                y2="9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <line
                x1="9"
                y1="1"
                x2="1"
                y2="9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => closeTab(tab.id)}>Schließen</ContextMenuItem>
        <ContextMenuItem disabled={index === 0} onSelect={() => onMove(-1)}>
          Nach links verschieben
        </ContextMenuItem>
        <ContextMenuItem disabled={index === count - 1} onSelect={() => onMove(1)}>
          Nach rechts verschieben
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};

export default Tab;
