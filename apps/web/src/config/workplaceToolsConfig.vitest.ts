import { describe, expect, it } from 'vitest';

import { getFavouriteItemsById, isFavouritableItem } from './sidebarFavouritesConfig';
import {
  WORKPLACE_TOOLS,
  isFavouritableTool,
  type WorkplaceToolItem,
} from './workplaceToolsConfig';

const byId = (id: string): WorkplaceToolItem => {
  const tool = WORKPLACE_TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`fixture missing tool ${id}`);
  return tool;
};

const ICON = byId('marktplatz').icon;
// The link-tile catalog has no external-link entries, so build one to exercise
// the `href` branch of the favouritable guard.
const externalTool: WorkplaceToolItem = {
  id: 'external-fixture',
  title: 'External',
  description: '',
  href: 'https://example.com',
  icon: ICON,
};

describe('isFavouritableTool', () => {
  it('accepts internal-route tools', () => {
    expect(isFavouritableTool(byId('marktplatz'))).toBe(true);
  });

  it('rejects external-link tools', () => {
    expect(isFavouritableTool(externalTool)).toBe(false);
  });
});

describe('sidebar favourites registration', () => {
  it('registers internal workplace tools as favouritable', () => {
    expect(isFavouritableItem('agents')).toBe(true);
    expect(getFavouriteItemsById(['agents'])).toHaveLength(1);
  });

  it('does not register unknown tool ids', () => {
    expect(isFavouritableItem('external-fixture')).toBe(false);
  });

  it('keeps pins for tools every instance offers', () => {
    const ids = ['canvas-vorlagen', 'reels-untertitel', 'agents'];
    expect(getFavouriteItemsById(ids, 'production').map((i) => i.id)).toEqual(ids);
    expect(getFavouriteItemsById(ids, 'bgst').map((i) => i.id)).toEqual(ids);
  });
});
