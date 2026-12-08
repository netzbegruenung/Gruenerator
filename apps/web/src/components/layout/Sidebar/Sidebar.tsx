import { useAgentStore, setThreadListSlot, useUserProfileStore } from '@gruenerator/chat/stores';
import { getAgentSlug, getSlimAgent } from '@gruenerator/shared/agents';
import { buildGroupPath } from '@gruenerator/shared/groups';
import { buildNotebookSlug, sortByUsage } from '@gruenerator/shared/utils';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useIsMobile,
} from '@gruenerator/ui';
import { useEffect, useMemo, useCallback, useRef, useState, memo, lazy, Suspense } from 'react';
import { type IconType } from 'react-icons';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { getFavouriteItemsById } from '../../../config/sidebarFavouritesConfig';
import { useCanSeeSites } from '../../../config/sitesGate';
import { useUserAgents } from '../../../features/agents/api';
import { useNotebookCollections } from '../../../features/auth/hooks/useProfileData';
import { useGroups } from '../../../features/groups/hooks/useGroups';
import { useSharedNotebookCollections } from '../../../features/notebook/hooks/useSharedNotebookCollections';
import { useItemUsage } from '../../../features/usage/useItemUsage';
import { useStartLayout } from '../../../hooks/useStartLayout';
import useAgentFavoritesStore from '../../../stores/agentFavoritesStore';
import { useAuthStore } from '../../../stores/authStore';
import useSidebarFavouritesStore, {
  notebookFavouriteId,
  projektFavouriteId,
} from '../../../stores/sidebarFavouritesStore';
import useSidebarStore from '../../../stores/sidebarStore';
import { StatusBadge } from '../../common/StatusBadge';
import {
  GLOBAL_SEARCH_ITEM_ID,
  getDirectMenuItems,
  getMobileOnlyMenuItems,
  type MenuItemType,
} from '../Header/menuData';

import { FriendsSidebarSection } from './FriendsSidebarSection';
import { NavTooltip } from './NavTooltip';
import { buildRoleShortcuts } from './roleShortcuts';
import { RoleShortcutsSidebarSection } from './RoleShortcutsSidebarSection';
import SidebarAccount from './SidebarAccount';
import { getAgentIcon } from './sidebarAgentConfig';
import { headerIconButtonClass, iconClass, menuLinkClass } from './sidebarStyles';

import { CURRENT_INSTANCE } from '@/config/instance';
import {
  FiSidebar,
  FiX,
  LuFolderCog,
  PiBooks,
  PiSignIn,
  PiSparkle,
  PiStarFill,
} from '@/config/shellIcons.generated';
import { cn } from '@/utils/cn';
import { isWorkplaceSurface, startTabLink } from '@/utils/startpage';
import '../../../assets/styles/components/layout/sidebar.css';

// The Sidebar renders on every route; keep cmdk and the feature index out of
// the main bundle and off the render path until the palette is actually opened.
const GlobalSearchDialog = lazy(() => import('../../../features/global-search/GlobalSearchDialog'));

interface SidebarProps {
  isDesktop?: boolean;
  onNavigate?: (path: string, title: string) => void;
  /** The rail is slid off-screen (`.sidebar-hidden`) while closed: take it out of tab order and AT. */
  railHidden?: boolean;
}

/** Projekte in der Seitenleiste: ein gewöhnlicher Eintrag, der auf die Übersicht führt. */
const PROJEKTE_NAV_ITEM: MenuItemType = {
  id: 'projekte',
  path: '/projekte',
  title: 'Projekte',
  description: 'Deine Projekte, Rezepte und Notebooks',
  icon: LuFolderCog,
  activePaths: ['/projekte', '/gruppen'],
};

const Sidebar = ({ isDesktop = false, onNavigate, railHidden = false }: SidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isOpen, close, open, toggle, forceExpanded } = useSidebarStore();
  const isMobile = useIsMobile();

  const user = useAuthStore((s) => s.user);
  const setLoginIntent = useAuthStore((s) => s.setLoginIntent);

  const locale = useAuthStore((state) => state.locale);
  const isAustrian = locale === 'de-AT';
  const canSeeSites = useCanSeeSites();
  const combined = useStartLayout() === 'combined';
  const startPage = useAuthStore((s) => s.user?.default_startpage ?? 'chat');
  // One page: Arbeiten is the start, and there is no Chat view to link to.
  const home = combined ? 'arbeiten' : startPage;
  // Workplace paints a wide, tinted gradient behind the (fixed, translucent)
  // sidebar. bg-background/70 alone still reads as a near-solid panel — at
  // 70% opacity barely any of the gradient shows even with blur — so
  // workplace drops to a much lower alpha for a real glass effect. That low
  // alpha depends on the heavier blur to stay legible; accessibility.css
  // forces the sidebar back to the solid 85% fallback whenever
  // prefers-reduced-transparency strips backdrop-filter, so contrast never
  // rides on this low value once the blur is gone.
  const isWorkplaceRoute = isWorkplaceSurface(location.pathname);

  const accountMenuOpenRef = useRef(false);
  const roleMenuOpenRef = useRef(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Schnellauswahl je Rolle: Landesverbände (Landesgeschäftsstelle /
  // Landesorganisation) und Grüne Jugend, abschaltbar je Rolle in den
  // Einstellungen. Vor der Hydratation bleibt der Eintrag weg statt aufzublitzen.
  const profileRoles = useUserProfileStore((s) => s.roles);
  const profileLocale = useUserProfileStore((s) => s.locale);
  const profileHydrated = useUserProfileStore((s) => s.isHydrated);
  const roleShortcuts = useMemo(
    () =>
      profileHydrated ? buildRoleShortcuts(profileRoles, profileLocale, CURRENT_INSTANCE) : [],
    [profileHydrated, profileRoles, profileLocale]
  );

  const directMenuItems = useMemo(
    () => getDirectMenuItems({ isAustrian, canSeeSites, home, combined }),
    [isAustrian, canSeeSites, home, combined]
  );
  const mobileOnlyItems = useMemo(() => getMobileOnlyMenuItems(), []);
  // The "start" icon goes straight to /start (the page picks the user's preferred
  // tab) so the click, the mobile <Link to>, and active highlighting all resolve
  // to the same path without a hop through the `/` redirect.
  const additionalItems = useMemo<MenuItemType[]>(
    () =>
      [...Object.values(directMenuItems), ...Object.values(mobileOnlyItems)]
        // Search is placed separately (header row or right below Workplace).
        // Sites is reached from the Workplace, not the sidebar.
        .filter((item) => item.id !== GLOBAL_SEARCH_ITEM_ID && item.id !== 'sites')
        .map((item) => (item.id === 'startseite' ? { ...item, path: startTabLink('chat') } : item)),
    [directMenuItems, mobileOnlyItems]
  );
  const searchItem = directMenuItems[GLOBAL_SEARCH_ITEM_ID];
  const sidebarExpanded = isOpen || forceExpanded;
  // Web desktop rail: the sidebar carries its own header row (wordmark, search, toggle).
  // Search shows only in the expanded sidebar: there it sits in that row as a
  // tool; the collapsed rail has no search entry. Phones (Sheet) have a row of their
  // own with search in it (see below); Tauri has no header row and keeps search in
  // the list while open.
  const hasHeaderRow = !isDesktop && !isMobile;
  const showSearchInList = isDesktop && sidebarExpanded;

  // Close sidebar on route change
  useEffect(() => {
    if (!forceExpanded) {
      close();
    }
    // Intentionally keyed to pathname only: this must fire on navigation, not
    // when forceExpanded/close identities change (which would close mid-session).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Keyboard shortcuts: Escape to close, Ctrl/Cmd+B to toggle, Ctrl/Cmd+K to search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Radix dismisses the palette on Escape without stopping propagation, so
      // without this guard one Escape would also collapse the sidebar.
      if (e.key === 'Escape' && isOpen && !searchOpen) {
        close();
        return;
      }
      if (e.key === 'b' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, close, toggle, searchOpen]);

  const isActive = useCallback(
    (
      path: string,
      activePaths?: string[],
      activeQuery?: Record<string, string>,
      exactActivePaths?: string[]
    ) => {
      const pathMatches =
        (exactActivePaths?.some((p) => location.pathname === p) ?? false) ||
        (activePaths
          ? activePaths.some(
              (p) => location.pathname === p || location.pathname.startsWith(p + '/')
            )
          : location.pathname === path);
      if (!pathMatches) return false;
      if (!activeQuery) {
        // Plain path match: if other entries claim a query param on this path,
        // the no-query entry should NOT highlight when those params are set —
        // but we don't know about siblings here. Keep current behaviour.
        return true;
      }
      const params = new URLSearchParams(location.search);
      return Object.entries(activeQuery).every(([key, value]) => params.get(key) === value);
    },
    [location.pathname, location.search]
  );

  const handleLinkClick = useCallback(
    (path: string, title: string = '') => {
      if (onNavigate) {
        onNavigate(path, title);
      } else {
        void navigate(path);
      }
      close();
    },
    [navigate, close, onNavigate]
  );

  const handleChatClick = useCallback(() => {
    useAgentStore.getState().setChatViewMode('overview');
    // Exact match only: from a thread deep link (/chat/<slug>) we still need
    // to navigate back to /chat so the URL leaves the old thread.
    if (location.pathname === '/chat') {
      return;
    }
    if (onNavigate) {
      onNavigate('/chat', 'Chat');
    } else {
      void navigate('/chat');
    }
  }, [navigate, onNavigate, location.pathname]);

  const handleMouseLeave = useCallback(
    (e: React.MouseEvent) => {
      // WebKit (the Tauri desktop webview) dispatches spurious `mouseleave`
      // events while the aside is mid `transition-[width]`: as the animating
      // edge sweeps across a stationary cursor it re-resolves the hover target
      // each frame and emits leave/enter pairs whose `relatedTarget` is a
      // DESCENDANT of the aside (a thread row, title, the More button…). Acting
      // on those collapses the sidebar, which immediately re-expands on the
      // paired enter → an open/close flicker loop while hovering threads.
      // Honor only genuine exits, where the pointer actually moved to something
      // outside the sidebar (main content, or the window).
      const rt = e.relatedTarget;
      if (rt instanceof Node && e.currentTarget.contains(rt)) return;
      if (!accountMenuOpenRef.current && !roleMenuOpenRef.current) {
        close();
      }
    },
    [close]
  );

  // Eingeklappt: `sr-only` statt `hidden`. `hidden` ist display:none und nimmt
  // das Label aus dem Accessibility-Tree — dann hat jeder Sidebar-Eintrag gar
  // keinen zugänglichen Namen mehr (axe: button-name/link-name, critical).
  // `sr-only` blendet es visuell genauso aus, lässt es aber für Screenreader
  // stehen. Gemessen: allein diese Zeile stand für 333 der 1027 Verstöße im
  // Baseline-Lauf. Siehe docs/barrierefreiheit-audit-plan.md.
  const titleClass = cn(
    'min-w-0 flex-1 truncate text-left text-[15px] font-medium leading-tight transition-all duration-150',
    sidebarExpanded ? 'opacity-100 translate-x-0' : 'sr-only'
  );

  const badgeClass = cn(
    'ml-auto transition-opacity duration-150',
    sidebarExpanded ? 'opacity-100' : 'hidden'
  );

  // Chat and Workplace (the two views of `/start`) lead the list.
  // On the one-page layout Chat is part of Workplace and has no entry of its own.
  const START_IDS = combined ? ['workplace'] : ['startseite', 'workplace'];
  const startItems = additionalItems.filter((item) => START_IDS.includes(item.id));
  const restItems = additionalItems.filter(
    (item) => !START_IDS.includes(item.id) && item.id !== 'startseite'
  );
  // Projekte steht oben an der Stelle der Grüneratoren; die Grüneratoren
  // (laufen aus, alles zieht zu den Projekten) rücken nach unten.
  const grueneratorenIndex = restItems.findIndex((item) => item.id === 'grueneratoren');
  const grueneratorenItem = grueneratorenIndex >= 0 ? restItems[grueneratorenIndex] : null;
  const itemsBeforeProjekte =
    grueneratorenIndex >= 0 ? restItems.slice(0, grueneratorenIndex) : restItems;
  const itemsAfterProjekte = grueneratorenIndex >= 0 ? restItems.slice(grueneratorenIndex + 1) : [];
  // The Chat logo is a filled mark with air around it: a touch larger (and
  // square, its own size is 1.1em × 1.1em) so it weighs like the outline icons.
  const navIconClass = (item: MenuItemType) =>
    cn(iconClass, item.icon === directMenuItems.startseite?.icon && 'size-[22px] -m-px');
  const renderNavItem = (item: MenuItemType) =>
    !item.path ? (
      <span key={item.id} className={menuLinkClass(false, true, !sidebarExpanded)}>
        {item.icon && <item.icon aria-hidden="true" className={navIconClass(item)} />}
        <span className={titleClass}>{item.title}</span>
        {item.badge && (
          <span className={badgeClass}>
            <StatusBadge type={item.badge} variant="sidebar" />
          </span>
        )}
      </span>
    ) : isDesktop ? (
      <NavTooltip key={item.id} label={item.title} collapsed={!sidebarExpanded}>
        <button
          onClick={() =>
            item.id === 'chat' ? handleChatClick() : handleLinkClick(item.path!, item.title)
          }
          className={menuLinkClass(
            isActive(item.path!, item.activePaths, item.activeQuery, item.exactActivePaths),
            false,
            !sidebarExpanded
          )}
          aria-current={
            isActive(item.path!, item.activePaths, item.activeQuery, item.exactActivePaths)
              ? 'page'
              : undefined
          }
          type="button"
        >
          {item.icon && <item.icon aria-hidden="true" className={navIconClass(item)} />}
          <span className={titleClass}>{item.title}</span>
          {item.badge && (
            <span className={badgeClass}>
              <StatusBadge type={item.badge} variant="sidebar" />
            </span>
          )}
        </button>
      </NavTooltip>
    ) : (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden
      <Link
        key={item.id}
        to={item.path!}
        // Chat and Workplace replaced the tabs on /start: the sidebar shows where you are.
        className={menuLinkClass(
          isActive(item.path!, item.activePaths, item.activeQuery, item.exactActivePaths),
          false,
          !sidebarExpanded
        )}
        aria-current={
          isActive(item.path!, item.activePaths, item.activeQuery, item.exactActivePaths)
            ? 'page'
            : undefined
        }
        onClick={() =>
          item.id === 'chat' ? handleChatClick() : handleLinkClick(item.path!, item.title)
        }
      >
        {item.icon && <item.icon aria-hidden="true" className={navIconClass(item)} />}
        <span className={titleClass}>{item.title}</span>
        {item.badge && (
          <span className={badgeClass}>
            <StatusBadge type={item.badge} variant="sidebar" />
          </span>
        )}
      </Link>
    );

  // Shared sidebar content rendered in both mobile Sheet and desktop aside
  const sidebarInner = (
    <>
      {/* Logo - desktop (Tauri) only */}
      {isDesktop && (
        <button
          className="flex items-center gap-3 py-3 px-4 m-0 bg-transparent border-none rounded-none cursor-pointer transition-colors w-full border-b border-grey-200 dark:border-grey-700 hover:bg-hover-alt"
          onClick={() => handleLinkClick('/', 'Start')}
          type="button"
          title="Zur Startseite"
        >
          <img src="/images/logo-square.png" alt="Grünerator" className="w-8 h-8 shrink-0" />
          {isOpen && (
            <span className="font-semibold text-base whitespace-nowrap text-primary-600 dark:text-primary-400">
              Grünerator
            </span>
          )}
        </button>
      )}

      {/* Phones: the panel opens over the page header (z-1010 over z-1002), so it
          brings its own row, as in the ChatGPT app: the wordmark, then search and close. */}
      {isMobile && !isDesktop && (
        <div className="flex h-14 shrink-0 items-center gap-1 pr-2 pl-4">
          <img
            src="/images/gruenerator_logo_gruen.svg"
            alt="Grünerator"
            className="mr-auto h-7 w-auto shrink-0 dark:hidden"
          />
          <img
            src="/images/gruenerator_logo_weiss.svg"
            alt=""
            aria-hidden="true"
            className="mr-auto hidden h-7 w-auto shrink-0 dark:block"
          />
          {searchItem?.icon && (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className={headerIconButtonClass}
              aria-label={searchItem.title}
              aria-haspopup="dialog"
            >
              <searchItem.icon aria-hidden="true" className={iconClass} />
            </button>
          )}
          <button
            type="button"
            onClick={close}
            className={headerIconButtonClass}
            aria-label="Menü schließen"
          >
            <FiX aria-hidden="true" className={iconClass} />
          </button>
        </div>
      )}

      {hasHeaderRow && (
        <div
          className={cn(
            'flex h-12 shrink-0 items-center',
            sidebarExpanded ? 'gap-1 pl-4 pr-2' : 'justify-center'
          )}
        >
          {sidebarExpanded ? (
            <>
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden */}
              <Link
                to={startTabLink('chat')}
                className="mr-auto flex min-w-0 items-center"
                onClick={() => handleLinkClick(startTabLink('chat'), 'Workplace')}
              >
                <img
                  src="/images/gruenerator_logo_gruen.svg"
                  alt="Grünerator"
                  className="h-7 w-auto shrink-0 dark:hidden"
                />
                <img
                  src="/images/gruenerator_logo_weiss.svg"
                  alt="Grünerator"
                  className="hidden h-7 w-auto shrink-0 dark:block"
                />
              </Link>
              {searchItem?.icon && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(true)}
                      className={headerIconButtonClass}
                      aria-label={searchItem.title}
                      aria-haspopup="dialog"
                    >
                      <searchItem.icon aria-hidden="true" className={iconClass} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{searchItem.title}</TooltipContent>
                </Tooltip>
              )}
              {!forceExpanded && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={close}
                      className={headerIconButtonClass}
                      aria-label="Menü schließen"
                      aria-expanded={true}
                    >
                      <FiSidebar aria-hidden="true" className={iconClass} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Menü schließen</TooltipContent>
                </Tooltip>
              )}
            </>
          ) : (
            <NavTooltip label="Menü öffnen" collapsed>
              <button
                type="button"
                onClick={open}
                className={headerIconButtonClass}
                aria-label="Menü öffnen"
                aria-expanded={false}
              >
                <FiSidebar aria-hidden="true" className={iconClass} />
              </button>
            </NavTooltip>
          )}
        </div>
      )}

      <nav
        aria-label="Hauptnavigation"
        data-tour="sidebar-nav"
        className={cn(
          'min-h-0 shrink overflow-x-hidden overflow-y-auto pb-sm',
          isDesktop ? 'pt-3' : 'pt-1'
        )}
      >
        {startItems.length > 0 && (
          <div className="flex flex-col gap-0 p-0">{startItems.map(renderNavItem)}</div>
        )}

        {showSearchInList && searchItem && (
          <div className="flex flex-col gap-0 p-0">
            <NavTooltip label={searchItem.title} collapsed={!sidebarExpanded}>
              <button
                onClick={() => setSearchOpen(true)}
                className={menuLinkClass(false, false, !sidebarExpanded)}
                type="button"
                aria-haspopup="dialog"
              >
                {searchItem.icon && <searchItem.icon aria-hidden="true" className={iconClass} />}
                <span className={titleClass}>{searchItem.title}</span>
              </button>
            </NavTooltip>
          </div>
        )}

        {/* Direct menu items - main navigation, with Projekte in the old Grüneratoren slot */}
        {itemsBeforeProjekte.length > 0 && (
          <div className="flex flex-col gap-0 p-0">{itemsBeforeProjekte.map(renderNavItem)}</div>
        )}

        {/* Projekte: immer da, auch in der eingeklappten Leiste; ein direkter
            Link auf die Übersicht, kein Popup */}
        <div className="flex flex-col gap-0 p-0">{renderNavItem(PROJEKTE_NAV_ITEM)}</div>

        {itemsAfterProjekte.length > 0 && (
          <div className="flex flex-col gap-0 p-0">{itemsAfterProjekte.map(renderNavItem)}</div>
        )}

        {/* Role quick-select (Landesverband, Grüne Jugend) — also in the collapsed rail */}
        {roleShortcuts.length > 0 && (
          <RoleShortcutsSidebarSection
            shortcuts={roleShortcuts}
            openRef={roleMenuOpenRef}
            titleClass={titleClass}
            collapsed={!sidebarExpanded}
            onNavigate={handleLinkClick}
            onClose={close}
          />
        )}

        {/* Grüneratoren laufen aus: nur in der ausgeklappten Seitenleiste */}
        {sidebarExpanded && grueneratorenItem && (
          <div className="flex flex-col gap-0 p-0">{renderNavItem(grueneratorenItem)}</div>
        )}

        {/* Favourites */}
        <SidebarFavourites
          isOpen={isOpen}
          isDesktop={isDesktop}
          onLinkClick={handleLinkClick}
          isActive={isActive}
          forceExpanded={forceExpanded}
        />
      </nav>

      {/* Scroll region: chat threads */}
      <div
        data-tour="sidebar-chats"
        className={cn(
          'flex-1 min-h-0 overflow-y-auto scrollbar-thin',
          !sidebarExpanded && 'hidden'
        )}
      >
        {/* Registers the slot node synchronously (ref callback fires during
            commit), so the global chat runtime's thread-list portal follows it
            atomically across per-route remounts — no flicker. */}
        {user && <FriendsSidebarSection onNavigate={handleLinkClick} />}
        <div ref={setThreadListSlot} id="chat-thread-portal-slot" className="mt-2" />
      </div>

      {/* Account block (authenticated) or login button */}
      {user ? (
        <SidebarAccount
          sidebarExpanded={sidebarExpanded}
          openRef={accountMenuOpenRef}
          // The collapsed web rail has search at the bottom, above the bell.
          onSearch={hasHeaderRow ? () => setSearchOpen(true) : undefined}
        />
      ) : (
        <div className="mt-auto px-2 py-2 shrink-0">
          <NavTooltip label="Anmelden" collapsed={!sidebarExpanded}>
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden */}
            <Link
              to="/login"
              className={menuLinkClass(false, false, !sidebarExpanded)}
              onClick={() => setLoginIntent()}
            >
              <PiSignIn aria-hidden="true" className={iconClass} />
              <span className={titleClass}>Anmelden</span>
            </Link>
          </NavTooltip>
        </div>
      )}

      {/* Legal links - only shown when sidebar is expanded */}
      {sidebarExpanded && (
        <div className="shrink-0 px-4 pb-3 pt-1 flex items-center gap-2 text-xs text-foreground opacity-60">
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden */}
          <Link
            to="/impressum"
            className="hover:text-primary-500 hover:underline transition-colors"
            onClick={() => handleLinkClick('/impressum', 'Impressum')}
          >
            Impressum
          </Link>
          <span aria-hidden="true">·</span>
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden */}
          <Link
            to="/datenschutz"
            className="hover:text-primary-500 hover:underline transition-colors"
            onClick={() => handleLinkClick('/datenschutz', 'Datenschutz')}
          >
            Datenschutz
          </Link>
        </div>
      )}
    </>
  );

  return (
    <>
      {searchOpen && (
        <Suspense fallback={null}>
          <GlobalSearchDialog open onOpenChange={setSearchOpen} />
        </Suspense>
      )}

      {/* Mobile: Sheet overlay */}
      {isMobile && !isDesktop && (
        <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : close())}>
          <SheetContent
            side="left"
            showCloseButton={false}
            // Kein Glaseffekt wie auf Desktop: dort scheint ein dekorativer
            // Verlauf durch, hier der komplette Seiteninhalt. Bei 95% bleibt
            // nur eine Ahnung von Tiefe. Eigene Klasse statt .sidebar, weil
            // deren a11y-Fallback auf 85% hier ein Rückschritt wäre —
            // accessibility.css macht dieses Panel stattdessen ganz deckend.
            className="sidebar-mobile-panel w-[85vw] max-w-[288px] p-0 bg-background/95 backdrop-blur-xl flex flex-col gap-0 [&>div]:gap-0"
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            {sidebarInner}
          </SheetContent>
        </Sheet>
      )}

      {/* Desktop: fixed aside */}
      {(!isMobile || isDesktop) && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Hover-Erweiterung nur für die Maus; Tastatur nutzt Strg/Cmd+B zum Umschalten
        <aside
          data-tour="app-sidebar"
          className={cn(
            'sidebar fixed top-0 left-0 h-dvh z-[1001] flex flex-col overflow-hidden transition-[width] duration-200',
            // Desktop (non-Tauri) — frosted glass. The 56px collapsed rail on
            // workplace is narrow enough that bg-background/70 reads as a
            // near-solid wall against the gradient next to it — it drops to a
            // much lower alpha there. The hover-expanded 288px panel already
            // blends fine at /70 (more surface for the gradient to bleed
            // into), so it keeps the same value as every other route.
            // accessibility.css re-solidifies the collapsed rail back to /85
            // once blur is stripped (prefers-reduced-transparency / the a11y
            // setting), so contrast never rides on the low alpha alone.
            !isDesktop && 'md:w-14 bg-background/85',
            !isDesktop &&
              (isWorkplaceRoute && !sidebarExpanded
                ? 'supports-[backdrop-filter]:bg-background/20 backdrop-blur-2xl'
                : isWorkplaceRoute
                  ? 'supports-[backdrop-filter]:bg-background/70 backdrop-blur-2xl'
                  : 'supports-[backdrop-filter]:bg-background/70 backdrop-blur-xl'),
            !isDesktop && sidebarExpanded && 'md:w-[288px]',
            // Tauri desktop mode — keep native bar background, no blur
            isDesktop &&
              'top-[var(--titlebar-height)] h-[calc(100dvh-var(--titlebar-height))] bg-[var(--bar-background)]',
            isDesktop && !isOpen && 'w-16',
            isDesktop && isOpen && 'w-[220px]'
          )}
          aria-label="Hauptnavigation"
          // Slid off-screen at width 0 while closed (.sidebar-hidden): without
          // `inert` its links stay tabbable and focus lands off-screen.
          inert={railHidden && !sidebarExpanded}
          onMouseEnter={isDesktop ? open : undefined}
          onMouseLeave={isDesktop && !forceExpanded ? handleMouseLeave : undefined}
        >
          {sidebarInner}
        </aside>
      )}
    </>
  );
};

const SidebarFavourites = memo(function SidebarFavourites({
  isOpen,
  isDesktop,
  onLinkClick,
  isActive,
  forceExpanded,
}: {
  isOpen: boolean;
  isDesktop: boolean;
  onLinkClick: (path: string, title: string) => void;
  isActive: (path: string, activePaths?: string[], activeQuery?: Record<string, string>) => boolean;
  forceExpanded: boolean;
}) {
  const favouriteIds = useSidebarFavouritesStore((s) => s.favouriteIds);
  const removeFavourite = useSidebarFavouritesStore((s) => s.removeFavourite);
  const configItems = getFavouriteItemsById(favouriteIds);
  // Projekte in den Favoriten (`projekt:<id>`): aufgelöst über die eigene
  // Projektliste (dieselbe Abfrage wie der Projekte-Abschnitt). Ein Projekt,
  // das man verlassen hat oder das gelöscht ist, fällt still heraus.
  const { userGroups } = useGroups({ isActive: true });
  const projektItems = useMemo(() => {
    const byId = new Map((userGroups ?? []).map((g) => [projektFavouriteId(g.id), g]));
    return favouriteIds.flatMap((id) => {
      const g = byId.get(id);
      return g ? [{ id, title: g.name, path: buildGroupPath(g) }] : [];
    });
  }, [favouriteIds, userGroups]);
  // Eigene und geteilte Notebooks (`notebook:<id>`): abgefragt nur, wenn eins
  // angeheftet ist. Gelöschte oder nicht mehr geteilte fallen still heraus.
  const hasNotebookFavourite = favouriteIds.some((id) => id.startsWith('notebook:'));
  const { query: ownNotebooks } = useNotebookCollections({ isActive: hasNotebookFavourite });
  const sharedNotebooks = useSharedNotebookCollections({ enabled: hasNotebookFavourite });
  const notebookItems = useMemo(() => {
    if (!hasNotebookFavourite) return [];
    const byId = new Map(
      [...(ownNotebooks.data ?? []), ...(sharedNotebooks.data ?? [])].map((c) => [
        notebookFavouriteId(c.id),
        c,
      ])
    );
    return favouriteIds.flatMap((id) => {
      const c = byId.get(id);
      return c
        ? [
            {
              id,
              title: c.name,
              path: `/notebooks/${c.slug_suffix ? buildNotebookSlug(c.name, c.slug_suffix) : c.id}`,
            },
          ]
        : [];
    });
  }, [favouriteIds, hasNotebookFavourite, ownNotebooks.data, sharedNotebooks.data]);

  const favoriteIdentifiers = useAgentFavoritesStore((s) => s.favoriteIdentifiers);
  const favoriteTitles = useAgentFavoritesStore((s) => s.favoriteTitles);
  const toggleAgentFav = useAgentFavoritesStore((s) => s.toggle);
  const { data: userAgents = [] } = useUserAgents();
  const { data: agentUsage = {} } = useItemUsage('agent');

  // Agent favourites live in the normal favourites list. System agents resolve
  // from the static registry, the user's own from useUserAgents(); an agent
  // someone else built and shared via a project is in neither, so it falls back
  // to the title the store snapshotted when the star was set.
  // Within the user's manual favourites, float the most-recently/most-used to
  // the top; never-used keep their add order.
  const agentItems = useMemo(() => {
    const rows: { identifier: string; title: string; Icon: IconType; path: string }[] = [];
    for (const identifier of favoriteIdentifiers) {
      const sys = getSlimAgent(identifier);
      if (sys) {
        rows.push({
          identifier,
          title: sys.title,
          Icon: getAgentIcon(identifier),
          path: `/agents/${getAgentSlug(identifier)}`,
        });
        continue;
      }
      const ua = userAgents.find((a) => a.identifier === identifier || a.id === identifier);
      const title = ua?.title ?? favoriteTitles[identifier];
      if (title) {
        rows.push({
          identifier,
          title,
          Icon: PiSparkle,
          path: `/agents/${getAgentSlug(identifier)}`,
        });
      }
    }
    return sortByUsage(rows, (r) => r.identifier, agentUsage);
  }, [favoriteIdentifiers, favoriteTitles, userAgents, agentUsage]);

  const expanded = isOpen || forceExpanded;

  // Favourites only show in the expanded sidebar (no icon-only rail entries).
  if (!expanded) return null;
  if (
    configItems.length === 0 &&
    projektItems.length === 0 &&
    notebookItems.length === 0 &&
    agentItems.length === 0
  )
    return null;

  const titleClass = cn(
    'min-w-0 flex-1 truncate text-left text-[15px] font-medium leading-tight transition-all duration-150',
    expanded ? 'opacity-100 translate-x-0' : 'hidden'
  );

  const removeStar = (onRemove: () => void, title: string) => (
    <button
      type="button"
      className={cn(
        'ml-auto shrink-0 text-primary-600 dark:text-primary-400 hover:text-red-500 transition-all p-0.5',
        expanded ? 'opacity-100' : 'hidden'
      )}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onRemove();
      }}
      aria-label={`${title} aus Favoriten entfernen`}
      title="Aus Favoriten entfernen"
    >
      <PiStarFill size={14} />
    </button>
  );

  const renderRow = (
    key: string,
    icon: React.ReactNode,
    title: string,
    path: string,
    star: React.ReactNode
  ) => {
    const content = (
      <>
        {icon}
        <span className={titleClass}>{title}</span>
        {star}
      </>
    );
    return isDesktop ? (
      <NavTooltip key={key} label={title} collapsed={!expanded}>
        <button
          onClick={() => onLinkClick(path, title)}
          className={cn(menuLinkClass(isActive(path), false, !expanded), 'group')}
          aria-current={isActive(path) ? 'page' : undefined}
          type="button"
        >
          {content}
        </button>
      </NavTooltip>
    ) : (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; echte, tastaturzugängliche Navigation ist bereits vorhanden
      <Link
        key={key}
        to={path}
        className={cn(menuLinkClass(false, false, !expanded), 'group')}
        onClick={() => onLinkClick(path, title)}
      >
        {content}
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-0 p-0 mt-2">
      {configItems.map((item) =>
        renderRow(
          item.id,
          item.icon ? <item.icon aria-hidden="true" className={iconClass} /> : null,
          item.title,
          item.path,
          removeStar(() => removeFavourite(item.id), item.title)
        )
      )}
      {projektItems.map((p) =>
        renderRow(
          p.id,
          <LuFolderCog aria-hidden="true" className={iconClass} />,
          p.title,
          p.path,
          removeStar(() => removeFavourite(p.id), p.title)
        )
      )}
      {notebookItems.map((n) =>
        renderRow(
          n.id,
          <PiBooks aria-hidden="true" className={iconClass} />,
          n.title,
          n.path,
          removeStar(() => removeFavourite(n.id), n.title)
        )
      )}
      {agentItems.map((a) =>
        renderRow(
          `agent-${a.identifier}`,
          <a.Icon aria-hidden="true" className={iconClass} />,
          a.title,
          a.path,
          removeStar(() => toggleAgentFav(a.identifier), a.title)
        )
      )}
    </div>
  );
});

export default memo(Sidebar);
