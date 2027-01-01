import { describe, expect, it } from 'vitest';

import { migrateToolFavorites } from './toolFavoritesStore';

describe('migrateToolFavorites', () => {
  it('moves a starred Vorlagen tile to the Studio, in its place', () => {
    expect(migrateToolFavorites({ favorites: ['vorlagen', 'wissen'] })).toEqual({
      favorites: ['studio', 'wissen'],
    });
  });

  it('keeps one Studio when both were starred', () => {
    expect(migrateToolFavorites({ favorites: ['studio', 'vorlagen'] })).toEqual({
      favorites: ['studio'],
    });
  });

  it('leaves other favourites alone', () => {
    expect(migrateToolFavorites({ favorites: ['wissen', 'reel'] })).toEqual({
      favorites: ['wissen', 'reel'],
    });
  });

  it('drops what is not a list of ids', () => {
    expect(migrateToolFavorites(null)).toEqual({ favorites: [] });
    expect(migrateToolFavorites({ favorites: 'x' })).toEqual({ favorites: [] });
    expect(migrateToolFavorites({ favorites: ['wissen', 3] })).toEqual({ favorites: ['wissen'] });
  });
});
