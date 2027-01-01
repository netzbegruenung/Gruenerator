import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { ProjektRow } from './ProjektRow';

import type { GroupSummary } from '@gruenerator/shared/groups';

import useSidebarFavouritesStore from '@/stores/sidebarFavouritesStore';

const personalProjekt: GroupSummary = {
  id: 'projekt-1',
  name: 'Mein Projekt',
  role: 'admin',
  isAdmin: true,
  group_type: 'personal',
};

const teamProjekt: GroupSummary = {
  id: 'projekt-2',
  name: 'Grüne NRW',
  role: 'member',
  isAdmin: false,
  group_type: 'standard',
  member_count: 3,
};

describe('ProjektRow', () => {
  it('links to the group path built from the projekt', () => {
    renderWithProviders(<ProjektRow projekt={personalProjekt} />);
    expect(screen.getByRole('link', { name: /Mein Projekt/ })).toHaveAttribute(
      'href',
      '/projekte/projekt-1'
    );
  });

  it('shows the description but no member count or activity date', () => {
    renderWithProviders(
      <ProjektRow
        projekt={{
          ...teamProjekt,
          description: 'Wahlkampf 2027',
          last_activity_at: '2026-11-22T10:00:00Z',
        }}
      />
    );
    expect(screen.getByText('Wahlkampf 2027')).toBeInTheDocument();
    expect(screen.queryByText(/Mitglied/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gestern|Vor /)).not.toBeInTheDocument();
  });

  it('offers favourites to everyone and archiving only to admins', async () => {
    const { user, unmount } = renderWithProviders(<ProjektRow projekt={teamProjekt} />);
    await user.click(screen.getByRole('button', { name: 'Aktionen' }));
    expect(await screen.findByRole('menuitem', { name: /Zu Favoriten/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Archivieren/ })).not.toBeInTheDocument();
    unmount();
    renderWithProviders(<ProjektRow projekt={{ ...teamProjekt, isAdmin: true }} />);
    await user.click(screen.getByRole('button', { name: 'Aktionen' }));
    expect(await screen.findByRole('menuitem', { name: /Archivieren/ })).toBeInTheDocument();
  });

  it('puts the project into the sidebar favourites', async () => {
    const { user } = renderWithProviders(<ProjektRow projekt={teamProjekt} />);
    await user.click(screen.getByRole('button', { name: 'Aktionen' }));
    await user.click(await screen.findByRole('menuitem', { name: /Zu Favoriten/ }));
    expect(useSidebarFavouritesStore.getState().favouriteIds).toContain('projekt:projekt-2');
  });

  it('names its kind only where other kinds stand next to it', () => {
    const { rerender } = renderWithProviders(<ProjektRow projekt={personalProjekt} />);
    expect(screen.queryByText('Projekt')).not.toBeInTheDocument();
    rerender(<ProjektRow projekt={personalProjekt} kind="Projekt" />);
    expect(screen.getByText('Projekt')).toBeInTheDocument();
  });

  it('loads the avatar from the group avatar endpoint, not the stored filename', () => {
    const { container } = renderWithProviders(
      <ProjektRow projekt={{ ...teamProjekt, avatar_url: 'projekt-2-1700000000000.webp' }} />
    );
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/api/auth/groups/projekt-2/avatar?v=projekt-2-1700000000000.webp'
    );
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(
      <ul>
        <ProjektRow projekt={teamProjekt} />
      </ul>
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('renders a chosen colour through the audited palette variables', () => {
    const { container } = renderWithProviders(
      <ProjektRow projekt={{ ...teamProjekt, color: 'gruen' }} />
    );
    const badge = container.querySelector('svg')!;
    expect(badge.style.getPropertyValue('--tile-bg')).toBe('#DDEFD9');
    expect(badge.style.getPropertyValue('--tile-title-dark')).toBe('#A9D8AC');
  });

  it('ignores an unknown colour key and keeps the default tone', () => {
    const { container } = renderWithProviders(
      <ProjektRow projekt={{ ...teamProjekt, color: 'neon' }} />
    );
    const badge = container.querySelector('svg')!;
    expect(badge.style.getPropertyValue('--tile-bg')).toBe('');
  });

  it('marks an archived projekt in the meta line', () => {
    renderWithProviders(
      <ProjektRow projekt={{ ...teamProjekt, archived_at: '2026-11-22T10:00:00Z' }} />
    );
    expect(screen.getByText('Archiviert')).toBeInTheDocument();
  });
});
