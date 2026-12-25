import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DESKTOP_HOME_PATH } from '../utils/startpage';

/**
 * The desktop app has one fixed Start tab and one tab per opened content (document, board,
 * design, website). The URL decides which tab is active (`visit`, called by `DesktopTabsSync`),
 * so every way to a content opens or finds its tab without the caller knowing about tabs.
 */
export interface ContentTab {
  /** `contentTabId` of the route, so the same content never opens twice. */
  id: string;
  title: string;
  /** Where the tab was left, with query and hash. */
  route: string;
}

/** `null` is the Start tab. */
type ActiveTabId = string | null;

const CONTENT_ROUTES: { pattern: RegExp; title: string }[] = [
  // One tab per article of the docs, with or without the slash at the end.
  { pattern: /^\/doku(?:\/[^/]+)*(?=\/?$)/, title: 'Doku' },
  { pattern: /^\/office\/[^/]+/, title: 'Dokument' },
  { pattern: /^\/boards\/(?!public(?:\/|$))[^/]+/, title: 'Board' },
  { pattern: /^\/studio\/canvas\/[^/]+/, title: 'Design' },
  // The other `/sites/<word>` paths are pages of their own, see config/routes.ts.
  {
    pattern: /^\/sites\/(?!(?:erstellen|neu|chatbots|login|demo|edit)(?:\/|$))[^/]+/,
    title: 'Website',
  },
];

/** The tab a path belongs to, or null for everything that lives in the Start tab. */
export function contentTabId(pathname: string): string | null {
  for (const { pattern } of CONTENT_ROUTES) {
    const match = pattern.exec(pathname);
    if (match) return match[0];
  }
  return null;
}

const defaultTitle = (id: string) =>
  CONTENT_ROUTES.find(({ pattern }) => pattern.test(id))?.title ?? 'Inhalt';

interface TabsState {
  tabs: ContentTab[];
  activeTabId: ActiveTabId;
  /** Where the Start tab was left. */
  startRoute: string;
  /** The Start route before that: a redirect that ends in a content is no place to return to. */
  previousStartRoute: string;
  /** Tabs by last use, newest first; closing a tab goes back to the one used before it. */
  recent: ActiveTabId[];
}

interface TabsActions {
  /** The router moved to `pathname` + `suffix`; `replaced` for redirects. */
  visit: (pathname: string, suffix: string, replaced: boolean) => void;
  /** Closes a tab and returns the route to show next, or null when another tab was active. */
  closeTab: (id: string) => string | null;
  setTabTitle: (id: string, title: string) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  reset: () => void;
}

const INITIAL: TabsState = {
  tabs: [],
  activeTabId: null,
  startRoute: DESKTOP_HOME_PATH,
  previousStartRoute: DESKTOP_HOME_PATH,
  recent: [null],
};

const used = (recent: ActiveTabId[], id: ActiveTabId) => [id, ...recent.filter((r) => r !== id)];

function visit(state: TabsState, pathname: string, suffix: string, replaced: boolean): TabsState {
  const id = contentTabId(pathname);
  const route = pathname + suffix;
  const { activeTabId } = state;

  // A redirect out of a content (moved, deleted, renamed) leaves nothing to come back to.
  const left = replaced && activeTabId !== null && activeTabId !== id ? activeTabId : null;

  if (id === null) {
    return {
      tabs: state.tabs.filter((tab) => tab.id !== left),
      activeTabId: null,
      startRoute: route,
      previousStartRoute:
        replaced || route === state.startRoute ? state.previousStartRoute : state.startRoute,
      recent: used(
        state.recent.filter((r) => r !== left),
        null
      ),
    };
  }

  const known = state.tabs.some((tab) => tab.id === id);
  let tabs: ContentTab[];
  if (known) {
    tabs = state.tabs
      .filter((tab) => tab.id !== left)
      .map((tab) => (tab.id === id ? { ...tab, route } : tab));
  } else if (left !== null) {
    tabs = state.tabs.map((tab) => (tab.id === left ? { ...tab, id, route } : tab));
  } else {
    const activeIndex = state.tabs.findIndex((tab) => tab.id === activeTabId);
    const at = activeIndex === -1 ? state.tabs.length : activeIndex + 1;
    tabs = [...state.tabs];
    tabs.splice(at, 0, { id, title: defaultTitle(id), route });
  }

  return {
    tabs,
    activeTabId: id,
    startRoute: replaced && activeTabId === null ? state.previousStartRoute : state.startRoute,
    previousStartRoute: state.previousStartRoute,
    recent: used(
      state.recent.filter((r) => r !== left),
      id
    ),
  };
}

export const useDesktopTabsStore = create<TabsState & TabsActions>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      visit: (pathname, suffix, replaced) =>
        set((state) => visit(state, pathname, suffix, replaced)),

      closeTab: (id) => {
        const { tabs, activeTabId, startRoute, recent } = get();
        const remaining = tabs.filter((tab) => tab.id !== id);
        const nextRecent = recent.filter((r) => r !== id);
        if (activeTabId !== id) {
          set({ tabs: remaining, recent: nextRecent });
          return null;
        }
        const next = remaining.find((tab) => tab.id === nextRecent[0]) ?? null;
        set({ tabs: remaining, recent: nextRecent, activeTabId: next?.id ?? null });
        return next?.route ?? startRoute;
      },

      setTabTitle: (id, title) =>
        set((state) => ({
          tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, title } : tab)),
        })),

      reorderTabs: (fromIndex, toIndex) =>
        set((state) => {
          const moved = state.tabs[fromIndex];
          if (!moved) return state;
          const tabs = state.tabs.filter((tab) => tab !== moved);
          tabs.splice(toIndex, 0, moved);
          return { tabs };
        }),

      reset: () => set(INITIAL),
    }),
    {
      // For the session only: „Neu laden" keeps the tabs, a restart begins on Start.
      name: 'desktop-tabs',
      storage: createJSONStorage(() => sessionStorage),
      version: 1,
      migrate: () => INITIAL as TabsState & TabsActions,
    }
  )
);
