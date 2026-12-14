import { isToolOfferedIn } from '@gruenerator/shared/instances';
import { describe, expect, it } from 'vitest';

import { getMoreMenuItems, isFavouritableItem } from './sidebarFavouritesConfig';

describe('„Mehr“ menu catalogue', () => {
  it('lists the Workplace areas, the organising tiles and the pages without a tile', () => {
    expect(
      getMoreMenuItems({ canSeeSites: true, isAdmin: true }, 'production').map((i) => i.id)
    ).toEqual(['office', 'canvas', 'projekte', 'marktplatz', 'briefing', 'sites', 'admin']);
  });

  it('shows Sites only to accounts that may see it', () => {
    const ids = getMoreMenuItems({ canSeeSites: false, isAdmin: false }, 'production').map(
      (i) => i.id
    );
    expect(ids).not.toContain('sites');
  });

  it('shows the admin area only to instance admins', () => {
    const ids = getMoreMenuItems({ canSeeSites: true, isAdmin: false }, 'production').map(
      (i) => i.id
    );
    expect(ids).not.toContain('admin');
  });

  it('keeps old Notebooks and Grüneratoren pins resolvable', () => {
    expect(isFavouritableItem('wissen')).toBe(true);
    expect(isFavouritableItem('agents')).toBe(true);
  });

  it('makes every row starrable, so its star lands in the rail', () => {
    for (const item of getMoreMenuItems({ canSeeSites: true, isAdmin: true }, 'production')) {
      expect(isFavouritableItem(item.id)).toBe(true);
      expect(item.path.startsWith('/')).toBe(true);
    }
  });

  it('drops what an instance hides', () => {
    const ids = getMoreMenuItems({ canSeeSites: true, isAdmin: true }, 'bgst').map((i) => i.id);
    for (const id of ids) expect(isToolOfferedIn(id, 'bgst')).toBe(true);
  });
});
