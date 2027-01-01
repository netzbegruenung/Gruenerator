import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { Popover, PopoverAnchor, PopoverContent, cn } from '@gruenerator/ui';
import { useRef, useState, type ReactNode } from 'react';
import { FiList } from 'react-icons/fi';

import { useDraftFormat } from '../../draft/useDraftFormat';
import { useEditorPrefs } from '../../stores/editorPrefsStore';
import { useEditorStore } from '../../stores/editorStore';

import { GLASS } from './glass';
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
 * The bar over the preview: the page's layers (order, hide, duplicate, delete), once switched on
 * in Einstellungen. Scrolling down shrinks it to its icon; it opens again on the way up, on hover
 * or focus, and while its menu is open. On a phone the layers live in the tab bar.
 */
export function PageDock({ doc }: { doc: Document | null }) {
  const open = useEditorStore((s) => s.dockMenu === 'order');
  const setMenu = useEditorStore((s) => s.openDockMenu);
  const [hold, setHold] = useState(false);
  const scrolledAway = useScrollCollapse(doc, () => setMenu(null));
  const collapsed = scrolledAway && !hold && !open;
  const layers = useEditorPrefs((s) => s.layers);
  const isForm = useDraftFormat() !== null;
  const isMobile = useIsCanvasMobile();
  const barRef = useRef<HTMLDivElement>(null);
  // The bar's own button closes the menu itself.
  const stayOpen = (target: EventTarget | null) =>
    keepOpenFor(target) || (target instanceof Node && barRef.current?.contains(target) === true);

  if (!layers || isMobile || isForm) return null;

  return (
    <Popover open={open} onOpenChange={(next) => !next && setMenu(null)}>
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
            'absolute bottom-10 left-1/2 z-30 flex h-14 max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 rounded-[28px] px-1.5',
            GLASS
          )}
        >
          <DockButton
            label="Ebenen"
            ariaLabel="Ebenen"
            icon={<FiList className="size-5" />}
            collapsed={collapsed}
            expanded={open}
            onClick={() => setMenu(open ? null : 'order')}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        sideOffset={12}
        aria-label="Ebenen"
        className="max-h-[min(70vh,560px)] w-[420px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl p-3"
        onInteractOutside={(event) => {
          if (stayOpen(event.target)) event.preventDefault();
        }}
      >
        <LayersMenu />
      </PopoverContent>
    </Popover>
  );
}
