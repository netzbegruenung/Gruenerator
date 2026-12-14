import { useCallback } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

import { LEGACY_TOOL_ID_ALIASES } from '../config/toolRegistry';

const MAX_FAVOURITES = 6;

/** Ein Projekt in den Favoriten: `projekt:<groupId>` neben den Werkzeug-Ids. */
export const projektFavouriteId = (groupId: string): string => `projekt:${groupId}`;

/** Ein eigenes oder geteiltes Notebook in den Favoriten: `notebook:<collectionId>`. System-Notebooks behalten ihre Registry-Id. */
export const notebookFavouriteId = (collectionId: string): string => `notebook:${collectionId}`;

// Pinned ids survive tool renames in localStorage: map them onto the current
// ids on rehydrate so the star state and favourites-first ordering keep
// matching the renamed tiles. The alias map lives in the registry.
const canonicalizeIds = (ids: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    const canonical = LEGACY_TOOL_ID_ALIASES[id] ?? id;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
};

// Projekte was a fixed rail entry until the „Mehr“ menu; now it is a favourite
// that starts pinned, so the rail looks the same until someone unpins it.
const DEFAULT_FAVOURITES = ['projekte'];

interface SidebarFavouritesState {
  favouriteIds: string[];
}

interface SidebarFavouritesActions {
  addFavourite: (id: string) => void;
  removeFavourite: (id: string) => void;
  toggleFavourite: (id: string) => void;
  isFavourite: (id: string) => boolean;
  isFull: () => boolean;
}

type SidebarFavouritesStore = SidebarFavouritesState & SidebarFavouritesActions;

const useSidebarFavouritesStore = create<SidebarFavouritesStore>()(
  persist(
    (set, get) => ({
      favouriteIds: DEFAULT_FAVOURITES,

      addFavourite: (id: string) => {
        const { favouriteIds } = get();
        if (favouriteIds.length >= MAX_FAVOURITES || favouriteIds.includes(id)) return;
        set({ favouriteIds: [...favouriteIds, id] });
      },

      removeFavourite: (id: string) => {
        set({ favouriteIds: get().favouriteIds.filter((fid) => fid !== id) });
      },

      toggleFavourite: (id: string) => {
        const { favouriteIds, addFavourite, removeFavourite } = get();
        if (favouriteIds.includes(id)) {
          removeFavourite(id);
        } else {
          addFavourite(id);
        }
      },

      isFavourite: (id: string) => get().favouriteIds.includes(id),

      isFull: () => get().favouriteIds.length >= MAX_FAVOURITES,
    }),
    {
      name: 'sidebar-favourites',
      storage: createJSONStorage(() => localStorage),
      // v3: Office and Studio became the Workplace; a pinned `office` maps onto it.
      version: 3,
      migrate: (persisted, version) => {
        const state = persisted as SidebarFavouritesState;
        const ids = canonicalizeIds(state.favouriteIds ?? []);
        // v2: the fixed Projekte entry became a favourite. Keep it in everyone's
        // rail, even past the limit: dropping one of their own pins would be worse.
        return {
          ...state,
          favouriteIds: version < 2 ? canonicalizeIds([...DEFAULT_FAVOURITES, ...ids]) : ids,
        };
      },
    }
  )
);

/**
 * Hook for a single item's favourite status.
 * Only re-renders when THIS item's status changes (not when other items change).
 */
export function useIsFavourite(id: string): boolean {
  return useSidebarFavouritesStore(useCallback((s) => s.favouriteIds.includes(id), [id]));
}

/**
 * Hook for whether the favourites list is full.
 * Only re-renders when the count crosses the threshold.
 */
export function useIsFavouritesFull(): boolean {
  return useSidebarFavouritesStore((s) => s.favouriteIds.length >= MAX_FAVOURITES);
}

export default useSidebarFavouritesStore;
