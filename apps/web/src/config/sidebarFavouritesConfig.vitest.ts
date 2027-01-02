import { isToolOfferedIn } from '@gruenerator/shared/instances';
import { describe, expect, it } from 'vitest';

import {
  getFavouriteItemsById,
  getFixedRailItems,
  getMoreMenuItems,
  isFavouritableItem,
} from './sidebarFavouritesConfig';

describe('„Mehr“ menu catalogue', () => {
  it('keeps Workplace and Projekte out of the menu: they always stand in the rail', () => {
    expect(getFixedRailItems('production').map((i) => i.id)).toEqual(['canvas', 'projekte']);
    expect(getMoreMenuItems({ isAdmin: true }, 'production').map((i) => i.id)).toEqual([
      'marktplatz',
      'briefing',
      'admin',
    ]);
  });

  it('shows the admin area only to instance admins', () => {
    const ids = getMoreMenuItems({ isAdmin: false }, 'production').map((i) => i.id);
    expect(ids).not.toContain('admin');
  });

  it('keeps old Notebooks and Grüneratoren pins resolvable', () => {
    expect(isFavouritableItem('wissen')).toBe(true);
    expect(isFavouritableItem('agents')).toBe(true);
  });

  it('keeps an old Sites pin resolvable', () => {
    expect(getFavouriteItemsById(['sites'], 'production')[0]?.path).toBe('/sites');
  });

  it('makes every row starrable, so its star lands in the rail', () => {
    for (const item of getMoreMenuItems({ isAdmin: true }, 'production')) {
      expect(isFavouritableItem(item.id)).toBe(true);
      expect(item.path.startsWith('/')).toBe(true);
    }
  });

  it('drops what an instance hides', () => {
    const ids = getMoreMenuItems({ isAdmin: true }, 'bgst').map((i) => i.id);
    for (const id of ids) expect(isToolOfferedIn(id, 'bgst')).toBe(true);
  });
});
