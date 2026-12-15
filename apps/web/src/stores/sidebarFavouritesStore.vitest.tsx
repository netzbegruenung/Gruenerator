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

  it('starts with Workplace and Projekte pinned', async () => {
    const store = await loadStore();
    expect(store.getState().favouriteIds).toEqual(['canvas', 'projekte']);
  });

  it('puts Projekte in front of a v1 list that lacked it', async () => {
    const store = await loadStore({ state: { favouriteIds: ['scanner', 'wissen'] }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'projekte', 'scanner', 'wissen']);
  });

  it('does not duplicate Projekte when a v1 list already had it', async () => {
    const store = await loadStore({ state: { favouriteIds: ['wissen', 'projekte'] }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'projekte', 'wissen']);
  });

  it('keeps a full v1 list whole rather than dropping one of its pins', async () => {
    const full = ['sites', 'vorlagen', 'wissen', 'suche', 'scanner', 'transkription'];
    const store = await loadStore({ state: { favouriteIds: full }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'projekte', ...full]);
  });

  it('adds Workplace to a v2 list without restoring Projekte', async () => {
    const store = await loadStore({ state: { favouriteIds: ['wissen'] }, version: 2 });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'wissen']);
  });

  it('folds a pinned Office into the Workplace, once', async () => {
    const store = await loadStore({
      state: { favouriteIds: ['office', 'canvas', 'wissen'] },
      version: 2,
    });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'wissen']);
  });

  it('pins Workplace for existing v3 lists', async () => {
    const store = await loadStore({ state: { favouriteIds: ['wissen'] }, version: 3 });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'wissen']);
  });

  it('respects unpinned defaults in a v4 list', async () => {
    const store = await loadStore({ state: { favouriteIds: [] }, version: 4 });
    expect(store.getState().favouriteIds).toEqual([]);
  });
});
