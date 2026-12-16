import { create } from 'zustand';

interface TabSearchState {
  /** Counts taps on the „Suche" accessory; a focused `SearchFab` opens on a new value. */
  requestId: number;
  /** Whether the focused tab's search field is open, so the accessory steps aside. */
  searchOpen: boolean;
  request: () => void;
  setSearchOpen: (open: boolean) => void;
}

/**
 * Between the iOS tab bar's „Suche" accessory (`NativeTabBar`) and the page
 * search it opens (`SearchFab`). The accessory lives in the tab layout, the
 * search field in the page, so neither can reach the other through props.
 */
export const useTabSearchStore = create<TabSearchState>()((set) => ({
  requestId: 0,
  searchOpen: false,
  request: () => set((s) => ({ requestId: s.requestId + 1 })),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
}));
