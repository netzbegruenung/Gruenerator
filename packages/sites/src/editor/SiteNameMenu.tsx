import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { cn } from '@gruenerator/shared/utils';
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useDraft } from '../draft/SiteDraftContext';
import { useSitesPaths } from '../SitesContext';
import { useMultiPage } from '../stores/editorPrefsStore';
import { useEditorStore } from '../stores/editorStore';

import { TOUCH_TEXT } from './EditorTopBar';
import { PagesMenu } from './sidebar/PagePanel';

/** What the menu needs to know about the site, the same for every bar that shows the name. */
export interface SiteNavigation {
  handle: string;
  hasBlog: boolean;
  hasLanguages: boolean;
  /** The blog workspace is shown instead of a page. */
  blogOpen: boolean;
}

/** Whether there is anywhere to go: a one-pager without extras is only its name. */
export function useHasNavigation({ hasBlog, hasLanguages, blogOpen }: SiteNavigation): boolean {
  const multiPage = useMultiPage().enabled;
  return multiPage || hasBlog || hasLanguages || blogOpen;
}

/**
 * The site name, and under it only where to go on this website: pages, blog, languages. A
 * dropdown on a desktop, a sheet within thumb reach on a phone. What is done with the whole site
 * lives in the publish button's menu and in Einstellungen.
 */
export function SiteNameMenu({
  nav,
  editable = true,
  badge,
  note,
  sheetOnly = false,
}: {
  nav: SiteNavigation;
  /** A viewer has nothing to open here. */
  editable?: boolean;
  /** Phone only: beside the name (who else is here). */
  badge?: ReactNode;
  /** Phone only: under the heading of the sheet (who is here, by name). */
  note?: ReactNode;
  /** The app draws the name: only the sheet, opened from the app's menu. */
  sheetOnly?: boolean;
}) {
  const title = useDraft((d) => d.site_title.trim()) || 'Website';
  const isMobile = useIsCanvasMobile();
  const open = useEditorStore((s) => s.dockMenu === 'pages');
  const setMenu = useEditorStore((s) => s.openDockMenu);
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const multiPage = useMultiPage().enabled;
  const hasNavigation = useHasNavigation(nav);
  const paths = useSitesPaths();
  const navigate = useNavigate();

  const nameClass = 'truncate text-sm font-semibold text-foreground';
  if (!editable || !hasNavigation) {
    if (sheetOnly) return null;
    return (
      <span className="flex min-w-0 items-center gap-xs px-sm">
        <span className={nameClass}>{title}</span>
        {isMobile && badge}
      </span>
    );
  }

  const onOpenChange = (next: boolean) => setMenu(next ? 'pages' : null);
  const close = () => setMenu(null);
  const toSite = () => {
    if (nav.blogOpen) void navigate(paths.site(nav.handle));
  };
  const trigger = (
    <Button
      variant="ghost"
      size="sm"
      className={cn('min-w-0 shrink font-semibold max-canvas-mobile:px-2', TOUCH_TEXT)}
    >
      <span className="truncate">{title}</span>
      {isMobile && badge}
      <FiChevronDown className="text-grey-500" aria-hidden />
    </Button>
  );
  const menu = (
    <PagesMenu
      handle={nav.handle}
      multiPage={multiPage}
      onPage={!nav.blogOpen}
      onOpenPage={() => {
        close();
        toSite();
      }}
      onOpenBlog={
        nav.hasBlog || nav.blogOpen
          ? () => {
              close();
              openTab(null);
              void navigate(paths.blog(nav.handle));
            }
          : null
      }
      onOpenLanguages={
        nav.hasLanguages
          ? () => {
              close();
              openTab('sprachen');
              toSite();
            }
          : null
      }
    />
  );

  if (isMobile || sheetOnly) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        {!sheetOnly && <SheetTrigger asChild>{trigger}</SheetTrigger>}
        <SheetContent
          side="bottom"
          {...(!note && { 'aria-describedby': undefined })}
          className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[max(env(safe-area-inset-bottom),1rem)]"
        >
          <SheetHeader className="pr-12">
            <SheetTitle className="truncate text-lg">{title}</SheetTitle>
            {note && (
              <SheetDescription asChild>
                <div>{note}</div>
              </SheetDescription>
            )}
          </SheetHeader>
          <div className="px-sm pb-xs">{menu}</div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={`Bereiche von ${title}`}
        className="max-h-[min(80vh,640px)] w-[320px] overflow-y-auto rounded-2xl p-2"
        onInteractOutside={(event) => {
          // The confirmation before deleting a page opens over the menu and belongs to it.
          if (event.target instanceof Element && event.target.closest('[role="alertdialog"]'))
            event.preventDefault();
        }}
      >
        {menu}
      </PopoverContent>
    </Popover>
  );
}
