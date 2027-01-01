import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * What can sit in the two free places of the tab bar, between Start and Tools.
 * Ids are the tool ids of `components/tools/toolsConfig` (F1: persisted here).
 * `route` is the tab's file in `app/(tabs)`; `feature` is what the person needs access to.
 */
export const PINNABLE_TABS = [
  { id: 'projekte', label: 'Projekte', route: 'projekte', feature: null },
  { id: 'studio', label: 'Workplace', route: 'studio', feature: null },
  { id: 'marktplatz', label: 'Marktplatz', route: 'tab-marktplatz', feature: null },
  { id: 'uebersetzer', label: 'Übersetzer', route: 'tab-uebersetzer', feature: null },
  { id: 'parteitage', label: 'Parteitage', route: 'tab-parteitage', feature: 'parteitage' },
  { id: 'sites', label: 'Websites', route: 'tab-sites', feature: 'sites' },
] as const;

export type PinnableTab = (typeof PINNABLE_TABS)[number];
export type PinnableTabId = PinnableTab['id'];

export const MAX_TAB_SLOTS = 2;
export const DEFAULT_TAB_SLOTS: PinnableTabId[] = ['projekte', 'studio'];

export function isPinnableTab(id: string): id is PinnableTabId {
  return PINNABLE_TABS.some((t) => t.id === id);
}

export function pinnableTab(id: PinnableTabId): PinnableTab {
  return PINNABLE_TABS.find((t) => t.id === id) ?? PINNABLE_TABS[0];
}

/**
 * Pins `id`. With a free place it goes last; with none, it takes the place of
 * `replacing` (which must be pinned), so the bar keeps its order.
 */
export function pinTabSlot(
  slots: PinnableTabId[],
  id: PinnableTabId,
  replacing: PinnableTabId | null = null
): PinnableTabId[] {
  if (slots.includes(id)) return slots;
  if (slots.length < MAX_TAB_SLOTS) return [...slots, id];
  if (!replacing || !slots.includes(replacing)) return slots;
  return slots.map((s) => (s === replacing ? id : s));
}

export function unpinTabSlot(slots: PinnableTabId[], id: PinnableTabId): PinnableTabId[] {
  return slots.filter((s) => s !== id);
}

/** Keeps known ids only, each once, at most {@link MAX_TAB_SLOTS}. */
export function migrateTabSlots(persisted: unknown): { slots: PinnableTabId[] } {
  const raw =
    persisted && typeof persisted === 'object' ? (persisted as { slots?: unknown }).slots : null;
  if (!Array.isArray(raw)) return { slots: [...DEFAULT_TAB_SLOTS] };
  const slots: PinnableTabId[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && isPinnableTab(id) && !slots.includes(id)) slots.push(id);
  }
  return { slots: slots.slice(0, MAX_TAB_SLOTS) };
}

interface TabBarState {
  slots: PinnableTabId[];
  pin: (id: PinnableTabId, replacing?: PinnableTabId | null) => void;
  unpin: (id: PinnableTabId) => void;
}

/**
 * The person's tab bar: which two places sit between Start and Tools. Projekte
 * and the Workplace by default; a long press on a Tools tile changes it.
 */
export const useTabBarStore = create<TabBarState>()(
  persist(
    (set, get) => ({
      slots: [...DEFAULT_TAB_SLOTS],
      pin: (id, replacing = null) => set({ slots: pinTabSlot(get().slots, id, replacing) }),
      unpin: (id) => set({ slots: unpinTabSlot(get().slots, id) }),
    }),
    {
      name: 'gruenerator-tab-bar',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted) => migrateTabSlots(persisted),
      partialize: (s) => ({ slots: s.slots }),
    }
  )
);
