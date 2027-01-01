import { type EarlyAccessFeature } from '@gruenerator/contracts';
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
  const ids = (...features: EarlyAccessFeature[]) => toolTiles(new Set(features)).map((t) => t.id);

  it('shows Termine with any of its parts', () => {
    expect(ids('terminumfragen')).toContain('meetings');
    expect(ids('kalender')).toContain('meetings');
    expect(ids('sites')).not.toContain('meetings');
  });

  it('opens Sites through its fullscreen route, right before the Doku', () => {
    const sites = toolTiles(new Set(['sites'])).find((t) => t.id === 'sites');
    expect(sites && !isLinkTool(sites) ? sites.route : null).toBe('/(focused)/sites');
    const all = ids('meetings', 'sites');
    expect(all.indexOf('sites')).toBe(all.indexOf('doku') - 1);
    expect(ids('meetings')).not.toContain('sites');
  });

  it('leaves the tiles unchanged without access', () => {
    expect(toolTiles(new Set())).toEqual(TOOL_TILES);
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
