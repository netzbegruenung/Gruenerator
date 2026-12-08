import { isToolOfferedIn } from '@gruenerator/shared/instances';
import { describe, expect, it } from 'vitest';

import { getMoreMenuItems, isFavouritableItem } from './sidebarFavouritesConfig';

describe('„Mehr“ menu catalogue', () => {
  it('lists the Workplace areas, the organising tiles and the pages without a tile', () => {
    expect(getMoreMenuItems({ canSeeSites: true }, 'production').map((i) => i.id)).toEqual([
      'office',
      'canvas',
      'wissen',
      'projekte',
      'marktplatz',
      'agents',
      'briefing',
      'sites',
    ]);
  });

  it('shows Sites only to accounts that may see it', () => {
    const ids = getMoreMenuItems({ canSeeSites: false }, 'production').map((i) => i.id);
    expect(ids).not.toContain('sites');
  });

  it('makes every row starrable, so its star lands in the rail', () => {
    for (const item of getMoreMenuItems({ canSeeSites: true }, 'production')) {
      expect(isFavouritableItem(item.id)).toBe(true);
      expect(item.path.startsWith('/')).toBe(true);
    }
  });

  it('drops what an instance hides', () => {
    const ids = getMoreMenuItems({ canSeeSites: true }, 'bgst').map((i) => i.id);
    for (const id of ids) expect(isToolOfferedIn(id, 'bgst')).toBe(true);
  });
});
