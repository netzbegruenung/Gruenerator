import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import useSidebarFavouritesStore from '../../../stores/sidebarFavouritesStore';
import { useSidebarStore } from '../../../stores/sidebarStore';
import { server } from '../../../test/msw-server';
import { renderWithProviders } from '../../../test-utils';

import { FriendsSidebarSection } from './FriendsSidebarSection';
import Sidebar from './Sidebar';
import { HOVER_CLOSE_MS, HOVER_OPEN_MS } from './useSidebarHover';

const platform = vi.hoisted(() => ({ desktop: false }));
vi.mock('../../../utils/platform', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isDesktopApp: () => platform.desktop,
}));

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
    useSidebarFavouritesStore.setState({ favouriteIds: ['marktplatz'] });
  });

  it('shows the fixed entries and starred items as named rail entries, followed by „Mehr“', () => {
    renderWithProviders(<Sidebar />);
    // Collapsed, the label is sr-only, so the entry still has its name.
    expect(screen.getByRole('link', { name: 'Projekte' })).toHaveAttribute('href', '/projekte');
    expect(screen.getByRole('link', { name: 'Workplace' })).toHaveAttribute('href', '/workplace');
    expect(screen.getByRole('link', { name: 'Marktplatz' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mehr' })).toBeInTheDocument();
  });

  it('drops an unstarred item from the rail', () => {
    useSidebarFavouritesStore.setState({ favouriteIds: [] });
    renderWithProviders(<Sidebar />);
    expect(screen.queryByRole('link', { name: 'Marktplatz' })).not.toBeInTheDocument();
  });

  it('keeps Workplace and Projekte without any favourite, and without a star', () => {
    useSidebarFavouritesStore.setState({ favouriteIds: [] });
    renderWithProviders(<Sidebar />);
    expect(screen.getByRole('link', { name: 'Workplace' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Projekte' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /aus Favoriten entfernen/ })
    ).not.toBeInTheDocument();
  });
});

describe('Termine in the sidebar', () => {
  afterEach(() => useAuthStore.setState({ user: null }));

  it.each([true, false])('is an entry of its own while admins test it (admin: %s)', (is_admin) => {
    useAuthStore.setState({ user: { id: 'u1', is_admin } as never });
    renderWithProviders(<Sidebar />);
    expect(screen.queryAllByRole('link', { name: 'Termine' })).toHaveLength(is_admin ? 1 : 0);
  });

  it('stands below Projekte', () => {
    useSidebarFavouritesStore.setState({ favouriteIds: [] });
    useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never });
    renderWithProviders(<Sidebar />);
    const projekte = screen.getByRole('link', { name: 'Projekte' });
    const termine = screen.getByRole('link', { name: 'Termine' });
    expect(projekte.compareDocumentPosition(termine)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('Sidebar of the desktop app', () => {
  beforeEach(() => {
    useSidebarStore.setState({ isOpen: false, forceExpanded: false });
    useSidebarFavouritesStore.setState({ favouriteIds: ['marktplatz'] });
  });

  it('lists every area directly, without „Mehr“ and without repeating a starred one', () => {
    renderWithProviders(<Sidebar isDesktop />);
    for (const name of ['Workplace', 'Projekte', 'Marktplatz', 'Friends']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('opens with the toggle of the web, not by hovering an entry, and carries no logo', async () => {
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

describe('Sidebar opened by hovering its icon', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    platform.desktop = true;
    useSidebarStore.setState({ isOpen: false, hoverIcon: null, forceExpanded: false });
  });
  afterEach(() => {
    platform.desktop = false;
    vi.useRealTimers();
  });

  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };
  const icon = () => screen.getByRole('button', { name: 'Menü öffnen' });
  const isOpen = () => useSidebarStore.getState().isOpen;
  const hoverIcon = () => {
    fireEvent.pointerMove(icon(), { pointerType: 'mouse' });
    wait(HOVER_OPEN_MS);
  };

  it('opens after resting on the icon and closes once the pointer has left', () => {
    renderWithProviders(<Sidebar isDesktop />);
    hoverIcon();
    expect(isOpen()).toBe(true);
    fireEvent.pointerMove(screen.getByRole('button', { name: 'Projekte' }));
    wait(HOVER_CLOSE_MS);
    expect(isOpen()).toBe(true);
    fireEvent.pointerMove(document.body);
    wait(HOVER_CLOSE_MS);
    expect(isOpen()).toBe(false);
  });

  it('ignores a pointer that only crosses the icon, a finger, and the web', () => {
    renderWithProviders(<Sidebar isDesktop />);
    fireEvent.pointerMove(icon(), { pointerType: 'mouse' });
    fireEvent.pointerLeave(icon());
    wait(HOVER_OPEN_MS);
    fireEvent.pointerMove(icon(), { pointerType: 'touch' });
    wait(HOVER_OPEN_MS);
    platform.desktop = false;
    hoverIcon();
    expect(isOpen()).toBe(false);
  });

  it('stays open after a click where the icon was, without triggering the entry there', () => {
    renderWithProviders(<Sidebar isDesktop />);
    hoverIcon();
    // jsdom has no layout: icon and entry both sit at 0/0.
    fireEvent.click(screen.getByRole('button', { name: 'Projekte' }));
    expect(isOpen()).toBe(true);
    fireEvent.pointerMove(document.body);
    wait(HOVER_CLOSE_MS);
    expect(isOpen()).toBe(true);
  });

  it('stays open when it was opened by click', () => {
    renderWithProviders(<Sidebar isDesktop />);
    fireEvent.click(icon());
    fireEvent.pointerMove(document.body);
    wait(HOVER_CLOSE_MS);
    expect(isOpen()).toBe(true);
  });
});

describe('Sidebar friends', () => {
  beforeEach(() => {
    setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  });

  const serve = (friends: object[]) => {
    const asked = vi.fn();
    server.use(
      http.get('http://localhost/api/friends', ({ request }) => {
        asked(new URL(request.url).searchParams.get('known'));
        return HttpResponse.json({ friends });
      })
    );
    return asked;
  };

  it('draws only the friends the server lists', async () => {
    const asked = serve([
      {
        id: 'social',
        threadId: null,
        slugSuffix: null,
        threadTitle: null,
        unread: false,
        lastMessageAt: null,
      },
    ]);
    renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed={false} onNavigate={vi.fn()} />
    );

    expect(await screen.findByRole('button', { name: 'Aktivität von Soli' })).toBeInTheDocument();
    expect(asked).toHaveBeenCalledWith('social,assistenz');
  });

  it('draws no section while the rail is collapsed', async () => {
    const asked = serve([
      {
        id: 'social',
        proactive: true,
        pausedReason: null,
        hasThread: false,
        slugSuffix: null,
        threadTitle: null,
        unread: true,
        lastMessageAt: null,
      },
    ]);
    const { queryClient } = renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed onNavigate={vi.fn()} />
    );

    await waitFor(() => expect(queryClient.getQueryState(['friends'])?.status).toBe('success'));
    expect(asked).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Soli/ })).not.toBeInTheDocument();
  });

  it('draws no section when the list is empty', async () => {
    const asked = serve([]);
    const { queryClient } = renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed={false} onNavigate={vi.fn()} />
    );

    await waitFor(() => expect(queryClient.getQueryState(['friends'])?.status).toBe('success'));
    expect(asked).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Soli' })).not.toBeInTheDocument();
  });
});
