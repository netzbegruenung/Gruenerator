import { useAgentStore, useUserProfileStore } from '@gruenerator/chat/stores';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../test-utils';

import RolePage from './RolePage';

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
const query = vi.hoisted(() => ({ isError: false, refetch: vi.fn() }));
vi.mock('../user-defaults/userDefaultsQueries', () => ({ useUserDefaultsQuery: () => query }));
const groups = vi.hoisted(() => ({ data: null as Record<string, unknown>[] | null }));
vi.mock('@gruenerator/shared/groups', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUserGroups: () => groups,
}));

const lgsBerlin = {
  ebene: 'land',
  rolle: 'Mitarbeiter*in Landesgeschäftsstelle',
  bundesland: 'Berlin',
  showInSidebar: false,
};

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

function renderPage(key = 'gruene-berlin') {
  return renderWithProviders(
    <>
      <Routes>
        <Route path="/rolle/:key" element={<RolePage />} />
        <Route path="*" element={null} />
      </Routes>
      <Address />
    </>,
    { route: `/rolle/${key}` }
  );
}

beforeEach(() => {
  query.isError = false;
  groups.data = null;
  useUserProfileStore.getState().reset();
  useUserProfileStore.getState().hydrate({
    roles: [{ ebene: 'kreisverband', rolle: 'Vorstand' }, lgsBerlin],
    locale: 'de-DE',
    isHydrated: true,
  });
  useAgentStore.setState({ selectedAgentId: 'gruenerator-oeffentlichkeitsarbeit-berlin' });
});

describe('RolePage', () => {
  it('lists recipes, notebook and Marktplatz of a role, also one hidden in the sidebar', async () => {
    const { container } = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Grüne Berlin' })).toBeInTheDocument();
    const recipes = screen.getByRole('region', { name: 'Neuer Chat mit Rezept' });
    expect(within(recipes).getByRole('link', { name: 'PM Berlin (Partei)' })).toHaveAttribute(
      'href',
      '/notebooks/berlin?rezept=presse-berlin-partei'
    );
    // The hint to the model when to pick the recipe is not for the reader.
    expect(recipes).not.toHaveTextContent('Nutzen');
    const places = screen.getByRole('region', { name: 'Nachschlagen' });
    expect(
      within(places)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'))
    ).toEqual(['/notebooks/berlin', '/marktplatz/landesverband/gruene-berlin']);
    // Looking things up comes before writing.
    expect(places.compareDocumentPosition(recipes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the project of the Landesverband, also when it was renamed', async () => {
    const project = { role: 'member', isAdmin: false, slug_suffix: 'abc123' };
    groups.data = [
      { ...project, id: 'p1', name: 'Grüne Berlin' },
      { ...project, id: 'p2', name: 'LGS intern', auto_landesverband: 'berlin' },
      { ...project, id: 'p3', name: 'Grüne Bayern', auto_landesverband: 'bayern' },
    ];
    const { container } = renderPage();
    const places = screen.getByRole('region', { name: 'Nachschlagen' });
    const links = within(places).getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAccessibleName(/LGS intern/);
    expect(links[0]).toHaveAttribute('href', expect.stringContaining('abc123'));
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.type(screen.getByRole('searchbox'), 'intern');
    await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(1));
  });

  it('starts a new chat with the role of the page', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Neuer Chat' }));
    expect(screen.getByTestId('address')).toHaveTextContent('/chat');
    const role = { ebene: lgsBerlin.ebene, rolle: lgsBerlin.rolle };
    expect(useUserProfileStore.getState().activeRole).toEqual(role);
    // … und liegt auf dem frischen Entwurf, ohne Agent.
    const chat = useAgentStore.getState();
    expect(chat.selectedAgentId).toBeNull();
    expect(chat.threadMode).toBe('eigener');
    expect(chat.customRoleRef).toEqual(role);
    expect(chat.chatViewMode).toBe('overview');
  });

  it('filters by name and says when nothing matches', async () => {
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Grüne Berlin durchsuchen' });
    await userEvent.type(search, 'insta');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Nachschlagen' })).toBeNull());
    expect(screen.getAllByRole('link')).toHaveLength(1);
    await userEvent.type(search, 'xyz');
    expect(await screen.findByText(/Nichts gefunden/)).toBeInTheDocument();
  });

  it('leads to the roles when the page belongs to none of them', () => {
    renderPage('gruene-bayern');
    expect(screen.getByRole('link', { name: 'Rollen einrichten' })).toHaveAttribute(
      'href',
      '/settings/rollen'
    );
  });

  it('claims nothing about the roles before they are known', () => {
    useUserProfileStore.getState().reset();
    const { unmount } = renderPage();
    expect(screen.getByText('Wird geladen …')).toBeInTheDocument();
    unmount();
    query.isError = true;
    renderPage();
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeInTheDocument();
  });
});
