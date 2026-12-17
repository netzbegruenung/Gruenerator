import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { Popover, PopoverAnchor, PopoverContent, cn } from '@gruenerator/ui';
import { useRef, useState, type ReactNode } from 'react';
import { FiFile, FiHome, FiList } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useDraft } from '../../draft/SiteDraftContext';
import { useSitesPaths } from '../../SitesContext';
import { useEditorPrefs, useMultiPage } from '../../stores/editorPrefsStore';
import { useEditorStore, type DockMenu } from '../../stores/editorStore';
import { PagesMenu } from '../sidebar/PagePanel';
import { useCurrentPage } from '../useCurrentPage';

import { LayersMenu, keepOpenFor } from './LayersMenu';
import { useScrollCollapse } from './scrollCollapse';

function DockButton({
  label,
  ariaLabel,
  icon,
  collapsed,
  expanded,
  onClick,
}: {
  label: string;
  ariaLabel: string;
  icon: ReactNode;
  collapsed: boolean;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        'flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-base font-bold text-primary-600 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-expanded:bg-primary-50 dark:text-primary-300 dark:hover:bg-grey-800',
        'transition-[padding] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
        collapsed ? 'px-3' : 'px-[15px]'
      )}
    >
      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'overflow-hidden text-ellipsis whitespace-nowrap',
          'transition-[max-width,opacity,margin] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
          collapsed ? 'ml-0 max-w-0 opacity-0' : 'ml-2 max-w-48 opacity-100'
        )}
      >
        {label}
      </span>
    </button>
  );
}

/**
 * The bar over the preview: the page's layers (order, hide, duplicate, delete), and with more
 * pages switched on (`useMultiPage`) the page switch too. Scrolling down shrinks it to its icons
 * (on a phone it moves out of the way); it opens again on the way up, on hover or focus, and
 * while a menu is open.
 */
export function PageDock({
  doc,
  handle,
  postsLive,
}: {
  doc: Document | null;
  handle: string;
  postsLive: number;
}) {
  const menu = useEditorStore((s) => s.dockMenu);
  const setMenu = useEditorStore((s) => s.openDockMenu);
  const [hold, setHold] = useState(false);
  const scrolledAway = useScrollCollapse(doc, () => setMenu(null));
  const collapsed = scrolledAway && !hold && menu === null;
  const page = useCurrentPage();
  const isHome = useDraft((d) => d.pages[0]?.id === page.id);
  const multiPage = useMultiPage().enabled;
  const layers = useEditorPrefs((s) => s.layers);
  // On a phone the layers live in the tab bar; only the page switch floats here.
  const isMobile = useIsCanvasMobile();
  const showLayers = layers && !isMobile;
  // On a phone the panel is a sheet over the preview: the bar would float above it.
  const sheetOpen = useEditorStore((s) => s.sidebarTab !== null || s.elementPanel !== null);
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const pageName = isHome ? 'Startseite' : page.title.trim() || 'Ohne Titel';
  const toggle = (next: DockMenu) => setMenu(menu === next ? null : next);
  const barRef = useRef<HTMLDivElement>(null);
  // The bar's own buttons switch or close the menu themselves.
  const stayOpen = (target: EventTarget | null) =>
    keepOpenFor(target) || (target instanceof Node && barRef.current?.contains(target) === true);

  if (!multiPage && !showLayers) return null;

  return (
    <Popover
      open={menu !== null && !(isMobile && menu === 'order')}
      onOpenChange={(open) => !open && setMenu(null)}
    >
      <PopoverAnchor asChild>
        <div
          ref={barRef}
          role="toolbar"
          aria-label="Seite"
          onPointerEnter={() => setHold(true)}
          onPointerLeave={() => setHold(false)}
          onFocus={() => setHold(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setHold(false);
          }}
          className={cn(
            'absolute bottom-10 left-1/2 z-30 flex h-14 max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 rounded-[28px] bg-white px-1.5 shadow-xl ring-1 ring-black/5 dark:bg-grey-900 dark:ring-white/10',
            // On a phone it sits bottom right, above the floating tab bar (12px + 64px + gap),
            // and gets out of the way while scrolling down.
            'max-canvas-mobile:right-3 max-canvas-mobile:bottom-[calc(88px+env(safe-area-inset-bottom))] max-canvas-mobile:left-auto max-canvas-mobile:translate-x-0',
            'transition-[opacity,translate] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
            collapsed &&
              'max-canvas-mobile:pointer-events-none max-canvas-mobile:translate-y-4 max-canvas-mobile:opacity-0',
            sheetOpen && 'max-canvas-mobile:hidden'
          )}
        >
          {multiPage && (
            <DockButton
              label={pageName}
              ariaLabel={`Seite wechseln: ${pageName}`}
              icon={isHome ? <FiHome className="size-5" /> : <FiFile className="size-5" />}
              collapsed={collapsed}
              expanded={menu === 'pages'}
              onClick={() => toggle('pages')}
            />
          )}
          {showLayers && (
            <DockButton
              label="Ebenen"
              ariaLabel="Ebenen"
              icon={<FiList className="size-5" />}
              collapsed={collapsed}
              expanded={menu === 'order'}
              onClick={() => toggle('order')}
            />
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        sideOffset={12}
        aria-label={menu === 'pages' ? 'Seiten' : 'Ebenen'}
        className={cn(
          'max-h-[min(70vh,560px)] overflow-y-auto rounded-2xl p-3',
          menu === 'order' ? 'w-[420px]' : 'w-[320px]',
          'max-w-[calc(100vw-24px)]'
        )}
        onInteractOutside={(event) => {
          if (stayOpen(event.target)) event.preventDefault();
        }}
      >
        {menu === 'pages' && (
          <PagesMenu
            handle={handle}
            postsLive={postsLive}
            onOpenBlog={() => {
              setMenu(null);
              void navigate(paths.blog(handle));
            }}
          />
        )}
        {menu === 'order' && <LayersMenu />}
      </PopoverContent>
    </Popover>
  );
}
