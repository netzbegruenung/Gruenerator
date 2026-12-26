import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { type CalendarColor } from './colors';

interface CalendarViewState {
  /** The ids that are switched off, so a calendar that is new shows by itself. */
  hidden: string[];
  /** The projects that are switched on in „Mein Kalender“; a project starts off. */
  projects: string[];
  /** The colour each calendar was given when it was ticked. */
  colors: Record<string, CalendarColor>;
  /** The ticked ones whose given colour is theirs; unticking lets it go. */
  holding: string[];
  /** The colour a person chose; it always wins. */
  chosen: Record<string, CalendarColor>;
  setShown: (id: string, isShown: boolean) => void;
  setProjectShown: (id: string, isShown: boolean) => void;
  keepColors: (given: Record<string, CalendarColor>) => void;
  /** `null`: back to the automatic one. */
  chooseColor: (id: string, color: CalendarColor | null) => void;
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
      colors: {},
      holding: [],
      chosen: {},
      setShown: (id, isShown) =>
        set(({ hidden, holding }) => ({
          hidden: toggled(hidden, id, !isShown),
          holding: isShown ? holding : toggled(holding, id, false),
        })),
      setProjectShown: (id, isShown) =>
        set(({ projects, holding }) => ({
          projects: toggled(projects, id, isShown),
          holding: isShown ? holding : toggled(holding, id, false),
        })),
      keepColors: (given) =>
        set((state) => {
          const isNew = Object.entries(given).some(
            ([id, color]) => state.colors[id] !== color || !state.holding.includes(id)
          );
          return isNew
            ? {
                colors: { ...state.colors, ...given },
                holding: [...new Set([...state.holding, ...Object.keys(given)])],
              }
            : state;
        }),
      chooseColor: (id, color) =>
        set(({ chosen, holding }) => {
          const { [id]: _, ...others } = chosen;
          return {
            chosen: color ? { ...others, [id]: color } : others,
            holding: toggled(holding, id, false),
          };
        }),
    }),
    {
      name: 'gruenerator-kalender',
      version: 3,
      // Version 1 had only what was switched off, version 2 no colours.
      migrate: (state) =>
        ({
          projects: [],
          colors: {},
          holding: [],
          chosen: {},
          ...(state as object),
        }) as CalendarViewState,
    }
  )
);
