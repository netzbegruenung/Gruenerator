import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import useSidebarFavouritesStore from '../../../stores/sidebarFavouritesStore';
import { axe, renderWithProviders } from '../../../test-utils';

import { SidebarMoreMenu } from './SidebarMoreMenu';

function renderMenu(onNavigate = vi.fn()) {
  const openRef = { current: false };
  const view = renderWithProviders(
    <SidebarMoreMenu openRef={openRef} titleClass="" collapsed={false} onNavigate={onNavigate} />
  );
  return { ...view, openRef, onNavigate };
}

describe('SidebarMoreMenu', () => {
  beforeEach(() => useSidebarFavouritesStore.setState({ favouriteIds: ['projekte'] }));

  it('opens the areas and tells the sidebar it is open', async () => {
    const { user, openRef } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.getByRole('menuitem', { name: /^Workplace$/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Briefing$/ })).toBeInTheDocument();
    // The hover-collapse guard reads this; without it the rail closes under the menu.
    expect(openRef.current).toBe(true);
  });

  it('stars a row into the favourites and keeps the menu open', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    await user.click(screen.getByRole('menuitem', { name: 'Workplace zu Favoriten' }));
    expect(useSidebarFavouritesStore.getState().favouriteIds).toEqual(['projekte', 'canvas']);
    expect(
      screen.getByRole('menuitem', { name: 'Workplace aus Favoriten entfernen' })
    ).toBeInTheDocument();
  });

  it('unstars a starred row', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    await user.click(screen.getByRole('menuitem', { name: 'Projekte aus Favoriten entfernen' }));
    expect(useSidebarFavouritesStore.getState().favouriteIds).toEqual([]);
  });

  it('navigates and closes on a row', async () => {
    const { user, onNavigate, openRef } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    await user.click(screen.getByRole('menuitem', { name: /^Marktplatz$/ }));
    expect(onNavigate).toHaveBeenCalledWith('/marktplatz', 'Marktplatz');
    expect(openRef.current).toBe(false);
  });

  it('has no axe violations while open', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(await axe(screen.getByRole('menu'))).toHaveNoViolations();
  });
});
