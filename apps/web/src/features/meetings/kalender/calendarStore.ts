import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CalendarViewState {
  /** The ids that are switched off, so a calendar that is new shows by itself. */
  hidden: string[];
  setShown: (id: string, isShown: boolean) => void;
}

export const useCalendarStore = create<CalendarViewState>()(
  persist(
    (set) => ({
      hidden: [],
      setShown: (id, isShown) =>
        set(({ hidden }) => {
          const others = hidden.filter((other) => other !== id);
          return { hidden: isShown ? others : [...others, id] };
        }),
    }),
    {
      name: 'gruenerator-kalender',
      version: 1,
      // There is no earlier shape; anything else starts from the defaults.
      migrate: (state) => state as CalendarViewState,
    }
  )
);
