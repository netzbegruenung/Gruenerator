import { type RecentsFilter } from '@gruenerator/shared/hooks';
import { create } from 'zustand';

/**
 * The format „Zuletzt" is narrowed to. A store because the list remounts on
 * every page change; not persisted, so a reload starts at „Alles" again.
 */
export const useRecentsFilterStore = create<{
  filter: RecentsFilter;
  setFilter: (filter: RecentsFilter) => void;
}>((set) => ({
  filter: 'all',
  setFilter: (filter) => set({ filter }),
}));
