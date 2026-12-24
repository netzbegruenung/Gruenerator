import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** As long as the native side keeps a recording nobody evaluated. */
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

interface MeetingNotesStore {
  /** What the person wrote down during a recording, by its id. */
  notes: Record<string, { text: string; savedAt: number }>;
  write: (id: string, text: string) => void;
  remove: (id: string) => void;
}

/** Stays on this computer until the recording is evaluated or deleted. */
export const useMeetingNotesStore = create<MeetingNotesStore>()(
  persist(
    (set) => ({
      notes: {},
      write: (id, text) =>
        set(({ notes }) => {
          const now = Date.now();
          const kept = Object.entries(notes).filter(([, { savedAt }]) => now - savedAt < KEPT_MS);
          return { notes: { ...Object.fromEntries(kept), [id]: { text, savedAt: now } } };
        }),
      remove: (id) =>
        set(({ notes: { [id]: _removed, ...notes } }) => ({
          notes,
        })),
    }),
    {
      // F0: never rename the key. Bump `version` and migrate instead.
      name: 'gruenerator-meeting-notes',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      migrate: (persisted) => persisted as MeetingNotesStore,
    }
  )
);
