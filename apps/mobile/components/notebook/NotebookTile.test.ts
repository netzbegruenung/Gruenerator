import { describe, expect, it } from '@jest/globals';

import { notebookTileSize } from './NotebookTile';

// 402 pt iPhone 17 Pro minus the page inset: the width the Wissen grid gets.
const PHONE = 362;

describe('notebookTileSize', () => {
  it('draws two tiles per row on a phone at normal text size', () => {
    expect(notebookTileSize(PHONE, 1)).toBeLessThan(PHONE / 2);
  });

  // In a 177 pt square „Zum Marktplatz" was cut to „Zum Mark" (iOS AX5, #6271).
  it('gives a tile the whole row on a phone at the large accessibility sizes', () => {
    expect(notebookTileSize(PHONE, 1.6)).toBe(PHONE);
    expect(notebookTileSize(PHONE, 3.1)).toBe(PHONE);
  });

  it('keeps several columns on a tablet even then', () => {
    expect(notebookTileSize(1000, 3.1)).toBeLessThan(1000 / 2);
  });
});
