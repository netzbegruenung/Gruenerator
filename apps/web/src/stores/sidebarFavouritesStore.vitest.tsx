import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * jsdom lane: `migrate` only runs while rehydrating from localStorage. Each
 * case seeds storage, then imports the module fresh against it.
 */
const KEY = 'sidebar-favourites';

async function loadStore(persisted?: { state: unknown; version: number }) {
  localStorage.clear();
  if (persisted) localStorage.setItem(KEY, JSON.stringify(persisted));
  vi.resetModules();
  const mod = await import('./sidebarFavouritesStore');
  return mod.default;
}

describe('sidebarFavouritesStore', () => {
  beforeEach(() => localStorage.clear());

  it('starts empty: Workplace and Projekte are fixed rail entries, not favourites', async () => {
    const store = await loadStore();
    expect(store.getState().favouriteIds).toEqual([]);
  });

  it.each([1, 2, 3, 4])('drops the two fixed entries from a v%i list', async (version) => {
    const store = await loadStore({
      state: { favouriteIds: ['canvas', 'scanner', 'projekte', 'wissen'] },
      version,
    });
    expect(store.getState().favouriteIds).toEqual(['scanner', 'wissen']);
  });

  it('frees the two slots a full v4 list spent on them', async () => {
    const full = ['canvas', 'projekte', 'sites', 'vorlagen', 'wissen', 'suche'];
    const store = await loadStore({ state: { favouriteIds: full }, version: 4 });
    expect(store.getState().favouriteIds).toEqual(['sites', 'vorlagen', 'wissen', 'suche']);
    expect(store.getState().isFull()).toBe(false);
  });

  it('folds a pinned Office into the Workplace, which is then dropped', async () => {
    const store = await loadStore({ state: { favouriteIds: ['office', 'wissen'] }, version: 2 });
    expect(store.getState().favouriteIds).toEqual(['wissen']);
  });

  it('refuses to star a fixed entry', async () => {
    const store = await loadStore();
    store.getState().toggleFavourite('projekte');
    store.getState().toggleFavourite('wissen');
    expect(store.getState().favouriteIds).toEqual(['wissen']);
  });
});
