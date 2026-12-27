import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Which calendars the person has on screen; this device only. */
interface CalendarChoiceState {
  /** The ids that are switched off, so a calendar that is new shows by itself. */
  hidden: string[];
  /** The projects that are switched on in the own calendar; a project starts off. */
  projects: string[];
  setShown: (id: string, isShown: boolean, isOptIn: boolean) => void;
}

const toggled = (ids: string[], id: string, isIn: boolean) => {
  const others = ids.filter((other) => other !== id);
  return isIn ? [...others, id] : others;
};

/** The stored state may be damaged, or written by a newer version: take what can be read. */
function readable(stored: unknown) {
  const state = (stored ?? {}) as Record<string, unknown>;
  const ids = (value: unknown) =>
    Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  return { hidden: ids(state.hidden), projects: ids(state.projects) };
}

export const useCalendarChoiceStore = create<CalendarChoiceState>()(
  persist(
    (set) => ({
      hidden: [],
      projects: [],
      setShown: (id, isShown, isOptIn) =>
        set(({ hidden, projects }) =>
          isOptIn
            ? { projects: toggled(projects, id, isShown) }
            : { hidden: toggled(hidden, id, !isShown) }
        ),
    }),
    {
      name: 'calendar-choice',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      migrate: (state) => state as CalendarChoiceState,
      merge: (stored, current) => ({ ...current, ...readable(stored) }),
    }
  )
);
