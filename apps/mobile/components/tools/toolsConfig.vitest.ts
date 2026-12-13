import { describe, expect, it } from 'vitest';

import { isLinkTool, WORKPLACE_TILES, workplaceTiles } from './toolsConfig';

describe('WORKPLACE_TILES', () => {
  it('opens the Vorlagen from the Studio, not from their own tile', () => {
    const ids = WORKPLACE_TILES.map((t) => t.id);
    expect(ids).toContain('studio');
    expect(ids).not.toContain('vorlagen');
  });

  it('has no Grüneratoren tile — Projekte is the place to work in', () => {
    const ids = WORKPLACE_TILES.map((t) => t.id);
    expect(ids).toContain('projekte');
    expect(ids).not.toContain('agents');
  });
});

describe('workplaceTiles', () => {
  it('shows Sites to instance admins only', () => {
    expect(workplaceTiles({ isAdmin: true }).map((t) => t.id)).toContain('sites');
    expect(workplaceTiles({ isAdmin: false }).map((t) => t.id)).not.toContain('sites');
  });

  it('opens Sites through its fullscreen route, right before the Doku', () => {
    const tiles = workplaceTiles({ isAdmin: true });
    const sites = tiles.find((t) => t.id === 'sites');
    expect(sites && !isLinkTool(sites) ? sites.route : null).toBe('/(fullscreen)/sites');
    const ids = tiles.map((t) => t.id);
    expect(ids.indexOf('sites')).toBe(ids.indexOf('doku') - 1);
  });

  it('leaves the tiles unchanged for everyone else', () => {
    expect(workplaceTiles({ isAdmin: false })).toEqual(WORKPLACE_TILES);
  });
});
