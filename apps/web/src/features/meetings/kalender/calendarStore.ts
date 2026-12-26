import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CalendarViewState {
  /** The ids that are switched off, so a calendar that is new shows by itself. */
  hidden: string[];
  /** The projects that are switched on in „Mein Kalender“; a project starts off. */
  projects: string[];
  setShown: (id: string, isShown: boolean) => void;
  setProjectShown: (id: string, isShown: boolean) => void;
}

const toggled = (ids: string[], id: string, isIn: boolean) => {
  const others = ids.filter((other) => other !== id);
  return isIn ? [...others, id] : others;
};

export const useCalendarStore = create<CalendarViewState>()(
  persist(
    (set) => ({
      hidden: [],
      projects: [],
      setShown: (id, isShown) => set(({ hidden }) => ({ hidden: toggled(hidden, id, !isShown) })),
      setProjectShown: (id, isShown) =>
        set(({ projects }) => ({ projects: toggled(projects, id, isShown) })),
    }),
    {
      name: 'gruenerator-kalender',
      version: 2,
      // Version 1 had only what was switched off.
      migrate: (state) => ({ projects: [], ...(state as object) }) as CalendarViewState,
    }
  )
);
