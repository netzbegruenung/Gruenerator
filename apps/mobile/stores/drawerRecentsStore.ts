import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Whether „Zuletzt" in the drawer is unfolded; the filter is not kept. */
export const useDrawerRecentsStore = create<{ expanded: boolean; toggle: () => void }>()(
  persist(
    (set) => ({
      expanded: true,
      toggle: () => set((state) => ({ expanded: !state.expanded })),
    }),
    {
      name: 'gruenerator-drawer-recents',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted) => persisted as { expanded: boolean; toggle: () => void },
      partialize: ({ expanded }) => ({ expanded }) as { expanded: boolean; toggle: () => void },
    }
  )
);
