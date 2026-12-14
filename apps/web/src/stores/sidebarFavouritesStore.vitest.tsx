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

  it('starts with Projekte pinned, where the fixed rail entry used to be', async () => {
    const store = await loadStore();
    expect(store.getState().favouriteIds).toEqual(['projekte']);
  });

  it('puts Projekte in front of a v1 list that lacked it', async () => {
    const store = await loadStore({ state: { favouriteIds: ['scanner', 'wissen'] }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['projekte', 'scanner', 'wissen']);
  });

  it('does not duplicate Projekte when a v1 list already had it', async () => {
    const store = await loadStore({ state: { favouriteIds: ['wissen', 'projekte'] }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['projekte', 'wissen']);
  });

  it('keeps a full v1 list whole rather than dropping one of its pins', async () => {
    const full = ['sites', 'canvas', 'wissen', 'suche', 'scanner', 'transkription'];
    const store = await loadStore({ state: { favouriteIds: full }, version: 1 });
    expect(store.getState().favouriteIds).toEqual(['projekte', ...full]);
  });

  it('leaves a v2 list alone, so unpinning Projekte sticks', async () => {
    const store = await loadStore({ state: { favouriteIds: ['wissen'] }, version: 2 });
    expect(store.getState().favouriteIds).toEqual(['wissen']);
  });

  it('folds a pinned Office into the Workplace, once', async () => {
    const store = await loadStore({
      state: { favouriteIds: ['office', 'canvas', 'wissen'] },
      version: 2,
    });
    expect(store.getState().favouriteIds).toEqual(['canvas', 'wissen']);
  });
});
