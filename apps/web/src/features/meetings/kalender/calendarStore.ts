import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { CALENDAR_COLORS, type CalendarColor } from './colors';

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

/** The stored state may be damaged, or written by a newer version: take what can be read. */
function readable(stored: unknown) {
  const state = (stored ?? {}) as Record<string, unknown>;
  const ids = (value: unknown) =>
    Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  const colors = (value: unknown) =>
    Object.fromEntries(
      Object.entries(
        typeof value === 'object' && !Array.isArray(value) ? (value ?? {}) : {}
      ).filter((entry): entry is [string, CalendarColor] =>
        (CALENDAR_COLORS as readonly unknown[]).includes(entry[1])
      )
    );
  return {
    hidden: ids(state.hidden),
    projects: ids(state.projects),
    colors: colors(state.colors),
    holding: ids(state.holding),
    chosen: colors(state.chosen),
  };
}

const toggled = (ids: string[], id: string, isIn: boolean) => {
  const others = ids.filter((other) => other !== id);
  return isIn ? [...others, id] : others;
};

export const useCalendarStore = create<CalendarViewState>()(
  persist(
    (set, get) => ({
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
      keepColors: (given) => {
        const { colors, holding } = get();
        const isNew = Object.entries(given).some(
          ([id, color]) => colors[id] !== color || !holding.includes(id)
        );
        // Not through `set` without a change: every one of them writes to storage, and a
        // tab that is out of date would put back what it has.
        if (!isNew) return;
        set({
          colors: { ...colors, ...given },
          holding: [...new Set([...holding, ...Object.keys(given)])],
        });
      },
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
      migrate: (state) => state as CalendarViewState,
      merge: (stored, current) => ({ ...current, ...readable(stored) }),
    }
  )
);
