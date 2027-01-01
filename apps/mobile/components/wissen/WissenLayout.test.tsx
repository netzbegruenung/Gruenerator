import { describe, expect, it } from '@jest/globals';

import { asideRowDirection, shelfTileWidth } from './WissenLayout';

describe('asideRowDirection', () => {
  it('keeps Trends and Umfragen side by side up to 150 % text size', () => {
    expect(asideRowDirection(1)).toBe('row');
    expect(asideRowDirection(1.5)).toBe('row');
  });

  it('stacks them at the larger accessibility sizes, where „Umfragen" broke mid-word (#6271)', () => {
    expect(asideRowDirection(1.6)).toBe('column');
    expect(asideRowDirection(3.1)).toBe('column');
  });
});

describe('shelfTileWidth', () => {
  it('keeps two shelf tiles per row up to 150 % text size', () => {
    expect(shelfTileWidth(1)).toEqual({ flexBasis: '45%', maxWidth: '50%' });
    expect(shelfTileWidth(1.5)).toEqual({ flexBasis: '45%', maxWidth: '50%' });
  });

  it('gives each tile the full width beyond, where „Meine Notebooks" broke mid-word (#6271)', () => {
    expect(shelfTileWidth(1.6)).toEqual({ flexBasis: '100%', maxWidth: '100%' });
    expect(shelfTileWidth(3.1)).toEqual({ flexBasis: '100%', maxWidth: '100%' });
  });
});
