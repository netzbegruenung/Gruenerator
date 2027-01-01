import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface ToolFavoritesState {
  favorites: string[];
}

interface ToolFavoritesActions {
  toggleFavorite: (id: string) => void;
  isFavorite: (id: string) => boolean;
}

/**
 * v0 → v1: the Vorlagen tile folded into the Studio (the catalogue opens from
 * there), so a starred `vorlagen` becomes `studio`, in its place and only once.
 */
export function migrateToolFavorites(persisted: unknown): ToolFavoritesState {
  const raw =
    persisted && typeof persisted === 'object'
      ? (persisted as { favorites?: unknown }).favorites
      : null;
  if (!Array.isArray(raw)) return { favorites: [] };
  const favorites: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string') continue;
    const next = id === 'vorlagen' ? 'studio' : id;
    if (!favorites.includes(next)) favorites.push(next);
  }
  return { favorites };
}

export const useToolFavoritesStore = create<ToolFavoritesState & ToolFavoritesActions>()(
  persist(
    (set, get) => ({
      favorites: [],

      toggleFavorite: (id: string) => {
        const current = get().favorites;
        set({
          favorites: current.includes(id) ? current.filter((f) => f !== id) : [...current, id],
        });
      },

      isFavorite: (id: string) => get().favorites.includes(id),
    }),
    {
      name: 'gruenerator-tool-favorites',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted) => migrateToolFavorites(persisted),
    }
  )
);
