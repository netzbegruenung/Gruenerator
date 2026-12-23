import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import useSidebarFavouritesStore from '../../../stores/sidebarFavouritesStore';
import { useSidebarStore } from '../../../stores/sidebarStore';
import { renderWithProviders } from '../../../test-utils';

import Sidebar from './Sidebar';

describe('Sidebar railHidden (collapsed rail off-screen)', () => {
  beforeEach(() => {
    useSidebarStore.setState({ isOpen: false, forceExpanded: false });
  });

  it('makes the hidden rail inert so its controls leave the tab order', () => {
    renderWithProviders(<Sidebar railHidden />);
    const aside = document.querySelector('aside[aria-label="Hauptnavigation"]');
    expect(aside).toHaveAttribute('inert');
  });

  it('keeps the rail interactive when it is not hidden', () => {
    renderWithProviders(<Sidebar />);
    const aside = document.querySelector('aside[aria-label="Hauptnavigation"]');
    expect(aside).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toBeInTheDocument();
  });

  it('is interactive again once the hidden rail is opened', () => {
    useSidebarStore.setState({ isOpen: true, forceExpanded: true });
    renderWithProviders(<Sidebar railHidden />);
    const aside = document.querySelector('aside[aria-label="Hauptnavigation"]');
    expect(aside).not.toHaveAttribute('inert');
  });
});

describe('Sidebar favourites in the collapsed rail', () => {
  beforeEach(() => {
    useSidebarStore.setState({ isOpen: false, forceExpanded: false });
    useSidebarFavouritesStore.setState({ favouriteIds: ['projekte', 'canvas'] });
  });

  it('shows starred items as named rail entries, followed by „Mehr“', () => {
    renderWithProviders(<Sidebar />);
    // Collapsed, the label is sr-only, so the entry still has its name.
    expect(screen.getByRole('link', { name: 'Projekte' })).toHaveAttribute('href', '/projekte');
    expect(screen.getByRole('link', { name: 'Workplace' })).toHaveAttribute('href', '/workplace');
    expect(screen.getByRole('button', { name: 'Mehr' })).toBeInTheDocument();
  });

  it('drops an unstarred item from the rail', () => {
    useSidebarFavouritesStore.setState({ favouriteIds: [] });
    renderWithProviders(<Sidebar />);
    expect(screen.queryByRole('link', { name: 'Workplace' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Projekte' })).not.toBeInTheDocument();
  });
});

describe('Sidebar of the desktop app', () => {
  beforeEach(() => {
    useSidebarStore.setState({ isOpen: false, forceExpanded: false });
    useSidebarFavouritesStore.setState({ favouriteIds: ['projekte'] });
  });

  it('lists every area directly, without „Mehr“ and without repeating a starred one', () => {
    renderWithProviders(<Sidebar isDesktop />);
    for (const name of ['Workplace', 'Projekte', 'Marktplatz', 'Briefing']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('opens with the toggle of the web, not by hovering, and carries no logo', async () => {
    const { user } = renderWithProviders(<Sidebar isDesktop />);
    expect(screen.queryByAltText('Grünerator')).not.toBeInTheDocument();
    await user.hover(screen.getByRole('button', { name: 'Projekte' }));
    expect(useSidebarStore.getState().isOpen).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    expect(screen.getByRole('button', { name: 'Menü schließen' })).toBeInTheDocument();
    expect(screen.queryByAltText('Grünerator')).not.toBeInTheDocument();
  });

  it('is gone inside a content tab', () => {
    renderWithProviders(<Sidebar isDesktop railHidden />);
    expect(document.querySelector('aside')).toHaveClass('hidden');
  });
});
