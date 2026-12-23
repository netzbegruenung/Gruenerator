import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import useSidebarFavouritesStore from '../../../stores/sidebarFavouritesStore';
import { axe, renderWithProviders } from '../../../test-utils';

import { SidebarMoreMenu } from './SidebarMoreMenu';

function renderMenu(onNavigate = vi.fn()) {
  const view = renderWithProviders(
    <SidebarMoreMenu titleClass="" collapsed={false} onNavigate={onNavigate} />
  );
  return { ...view, onNavigate };
}

describe('SidebarMoreMenu', () => {
  beforeEach(() => {
    useSidebarFavouritesStore.setState({ favouriteIds: ['projekte'] });
    useAuthStore.setState({ user: { id: 'u1', is_admin: false } as never });
  });

  it('opens the areas', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.getByRole('menuitem', { name: /^Workplace$/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Briefing$/ })).toBeInTheDocument();
  });

  it('offers neither Notebooks nor Grüneratoren, and Admin only to admins', async () => {
    const { user, unmount } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.queryByRole('menuitem', { name: /^Notebooks$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /^Grüneratoren$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /^Admin$/ })).not.toBeInTheDocument();
    unmount();

    useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never });
    const admin = renderMenu();
    await admin.user.click(screen.getByRole('button', { name: 'Mehr' }));
    await admin.user.click(screen.getByRole('menuitem', { name: /^Admin$/ }));
    expect(admin.onNavigate).toHaveBeenCalledWith('/admin', 'Admin');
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
    const { user, onNavigate } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    await user.click(screen.getByRole('menuitem', { name: /^Marktplatz$/ }));
    expect(onNavigate).toHaveBeenCalledWith('/marktplatz', 'Marktplatz');
  });

  it('has no axe violations while open', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(await axe(screen.getByRole('menu'))).toHaveNoViolations();
  });
});
