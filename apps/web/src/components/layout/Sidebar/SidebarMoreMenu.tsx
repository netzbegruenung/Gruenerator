import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  toast,
  useIsMobile,
} from '@gruenerator/ui';
import { type MutableRefObject, memo, useCallback, useMemo, useRef, useState } from 'react';

import { getMoreMenuItems } from '../../../config/sidebarFavouritesConfig';
import { useCanSeeSites } from '../../../config/sitesGate';
import { useAuthStore } from '../../../stores/authStore';
import useSidebarFavouritesStore from '../../../stores/sidebarFavouritesStore';

import { NavTooltip } from './NavTooltip';
import { iconClass, menuLinkClass } from './sidebarStyles';

import { PiDotsThree, PiStar, PiStarFill } from '@/config/shellIcons.generated';

interface SidebarMoreMenuProps {
  openRef: MutableRefObject<boolean>;
  titleClass: string;
  collapsed: boolean;
  onNavigate: (path: string, title: string) => void;
}

/**
 * „Mehr“: every area that is not always in the rail, each with its star.
 * A star here is the same favourite as the star on a Workplace tile, so a
 * starred row shows up in the rail above, also while it is collapsed.
 */
export const SidebarMoreMenu = memo(function SidebarMoreMenu({
  openRef,
  titleClass,
  collapsed,
  onNavigate,
}: SidebarMoreMenuProps) {
  const isMobile = useIsMobile();
  const canSeeSites = useCanSeeSites();
  // Hides the entry only; /admin itself is gated by RequireAdmin and the API.
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true);
  const items = useMemo(() => getMoreMenuItems({ canSeeSites, isAdmin }), [canSeeSites, isAdmin]);
  const favouriteIds = useSidebarFavouritesStore((s) => s.favouriteIds);
  const toggleFavourite = useSidebarFavouritesStore((s) => s.toggleFavourite);
  const isFull = useSidebarFavouritesStore((s) => s.isFull);
  const [open, setOpen] = useState(false);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      // Set synchronously so the sidebar's hover-collapse guard reads it in the same tick.
      openRef.current = next;
    },
    [openRef]
  );

  // After navigating, don't hand focus back to the trigger: in the collapsed
  // rail the focus ring and tooltip would stay on top of the new page.
  const navigatedRef = useRef(false);

  const go = useCallback(
    (path: string, title: string) => {
      navigatedRef.current = true;
      handleOpenChange(false);
      onNavigate(path, title);
    },
    [handleOpenChange, onNavigate]
  );

  const star = useCallback(
    (id: string, starred: boolean) => {
      if (!starred && isFull()) {
        toast.error('Die Favoriten sind voll. Entferne zuerst einen.');
        return;
      }
      toggleFavourite(id);
    },
    [isFull, toggleFavourite]
  );

  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-0 p-0">
      <DropdownMenu open={open} onOpenChange={handleOpenChange}>
        <NavTooltip label="Mehr" collapsed={collapsed}>
          <DropdownMenuTrigger asChild>
            <button className={menuLinkClass(false, false, collapsed)} type="button">
              <PiDotsThree aria-hidden="true" className={iconClass} />
              <span className={titleClass}>Mehr</span>
            </button>
          </DropdownMenuTrigger>
        </NavTooltip>
        <DropdownMenuContent
          side={isMobile ? 'bottom' : 'right'}
          align="start"
          sideOffset={8}
          onCloseAutoFocus={(event) => {
            if (navigatedRef.current) event.preventDefault();
            navigatedRef.current = false;
          }}
          className="w-72 bg-background/85 supports-[backdrop-filter]:bg-background/70 backdrop-blur-xl"
        >
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Mit dem Stern in die Seitenleiste
          </DropdownMenuLabel>
          {items.map((item) => {
            const starred = favouriteIds.includes(item.id);
            return (
              <div key={item.id} className="flex items-center gap-0.5">
                <DropdownMenuItem
                  className="min-w-0 flex-1"
                  onSelect={() => go(item.path, item.title)}
                >
                  <item.icon aria-hidden="true" className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                </DropdownMenuItem>
                {/* Its own menu item, so arrow keys reach it; selecting it keeps the menu open. */}
                <DropdownMenuItem
                  aria-label={
                    starred ? `${item.title} aus Favoriten entfernen` : `${item.title} zu Favoriten`
                  }
                  className="size-8 shrink-0 justify-center p-0"
                  onSelect={(event) => {
                    event.preventDefault();
                    star(item.id, starred);
                  }}
                >
                  {/* The colour sits on the icon: the menu item greys any svg without its own text- class. */}
                  {starred ? (
                    <PiStarFill
                      aria-hidden="true"
                      className="size-4 text-primary-600 dark:text-primary-400"
                    />
                  ) : (
                    <PiStar
                      aria-hidden="true"
                      className="size-4 text-grey-600 dark:text-grey-400"
                    />
                  )}
                </DropdownMenuItem>
              </div>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
});
