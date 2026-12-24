import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface MeetingSettingsStore {
  isShortcutOn: boolean;
  setShortcutOn: (isOn: boolean) => void;
  /** Whether a running call brings up the question to record it. */
  asksInCalls: boolean;
  setAsksInCalls: (asks: boolean) => void;
}

/** How the desktop app offers meeting recordings on this computer. */
export const useMeetingSettingsStore = create<MeetingSettingsStore>()(
  persist(
    (set) => ({
      isShortcutOn: true,
      setShortcutOn: (isShortcutOn) => set({ isShortcutOn }),
      asksInCalls: true,
      setAsksInCalls: (asksInCalls) => set({ asksInCalls }),
    }),
    {
      // F0: never rename the key. Bump `version` and migrate instead.
      name: 'gruenerator-meeting-settings',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      migrate: (persisted) => persisted as MeetingSettingsStore,
    }
  )
);
