import { describe, expect, it } from 'vitest';

import { isLinkTool, TOOL_TILES, toolTiles, WORKPLACE_TOOLS } from './toolsConfig';

describe('TOOL_TILES', () => {
  it('leaves Projekte and the Workplace to their tabs', () => {
    const ids = TOOL_TILES.map((t) => t.id);
    expect(ids).not.toContain('projekte');
    expect(ids).not.toContain('studio');
  });

  it('has no Wissen tile, its notebooks are on Projekte', () => {
    expect(TOOL_TILES.map((t) => t.id)).not.toContain('wissen');
  });

  it('has no Scanner tile', () => {
    expect(TOOL_TILES.map((t) => t.id)).not.toContain('scanner');
  });

  it('has no Grüneratoren or Vorlagen tile', () => {
    const ids = TOOL_TILES.map((t) => t.id);
    expect(ids).not.toContain('agents');
    expect(ids).not.toContain('vorlagen');
  });
});

describe('toolTiles', () => {
  it('shows Terminumfragen to instance admins only', () => {
    expect(toolTiles({ isAdmin: true }).map((t) => t.id)).toContain('terminumfragen');
    expect(toolTiles({ isAdmin: false }).map((t) => t.id)).not.toContain('terminumfragen');
  });

  it('shows Sites to instance admins only', () => {
    expect(toolTiles({ isAdmin: true }).map((t) => t.id)).toContain('sites');
    expect(toolTiles({ isAdmin: false }).map((t) => t.id)).not.toContain('sites');
  });

  it('opens Sites through its fullscreen route, right before the Doku', () => {
    const tiles = toolTiles({ isAdmin: true });
    const sites = tiles.find((t) => t.id === 'sites');
    expect(sites && !isLinkTool(sites) ? sites.route : null).toBe('/(focused)/sites');
    const ids = tiles.map((t) => t.id);
    expect(ids.indexOf('sites')).toBe(ids.indexOf('doku') - 1);
  });

  it('leaves the tiles unchanged for everyone else', () => {
    expect(toolTiles({ isAdmin: false })).toEqual(TOOL_TILES);
  });
});

describe('WORKPLACE_TOOLS', () => {
  it('holds Sticker & Hintergründe, not the format tiles', () => {
    const ids = WORKPLACE_TOOLS.map((t) => t.id);
    expect(ids).toEqual(['sticker']);
    expect(ids).not.toContain('reel');
    expect(ids).not.toContain('videoeditor');
  });
});
