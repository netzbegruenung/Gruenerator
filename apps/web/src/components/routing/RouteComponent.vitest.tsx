import { act, type ReactElement } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../config/routes';
import { renderWithProviders, screen, waitFor } from '../../test-utils';

import RouteComponent from './RouteComponent';

vi.mock('../../hooks/useAuth', () => ({
  authStatusQueryOptions: {
    queryKey: ['authStatus'],
    queryFn: () => new Promise(() => {}),
    gcTime: Infinity,
  },
}));

vi.mock('../layout/Sidebar', () => ({ Sidebar: () => <aside aria-label="Hauptnavigation" /> }));
vi.mock('../layout/DesktopTitlebar/DesktopTitlebar', () => ({ default: () => null }));
vi.mock('../desktop/UpdateNotification/UpdateNotification', () => ({ default: () => null }));

vi.mock('../../config/routes', async () => {
  const { lazy, useState } = await import('react');
  const page = (name: string) => {
    const Page = () => {
      const [count, setCount] = useState(0);
      return (
        <>
          <h1>{name}</h1>
          <button onClick={() => setCount(count + 1)}>Zähler {count}</button>
        </>
      );
    };
    return lazy(() => Promise.resolve({ default: Page }));
  };
  return {
    routes: [
      { path: '/startseite', component: page('Startseite'), public: true, layoutMode: 'noChrome' },
      { path: '/workplace', component: page('Workplace'), layoutMode: 'sidebarOnly' },
      { path: '/projekte', component: page('Projekte') },
      { path: '/office/:id', component: page('Dokument'), public: true, layoutMode: 'rail' },
    ],
  };
});

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="Adresse">{pathname + search}</output>;
}

function App(): ReactElement {
  return (
    <>
      <Link to="/workplace">zum Workplace</Link>
      <Link to="/projekte">zu Projekten</Link>
      <Link to="/office/a">zum Dokument</Link>
      <Routes>
        {routes.map(({ path, layoutMode }) => (
          <Route
            key={path}
            path={path}
            element={
              <RouteComponent
                path={path}
                darkMode={false}
                toggleDarkMode={() => {}}
                layoutMode={layoutMode}
              />
            }
          />
        ))}
        <Route path="*" element={<Where />} />
      </Routes>
    </>
  );
}

function renderAt(route: string, isAuthenticated: boolean | null) {
  const view = renderWithProviders(<App />, { route });
  if (isAuthenticated !== null) {
    act(() => void view.queryClient.setQueryData(['authStatus'], { isAuthenticated }));
  }
  return view;
}

const sidebar = () => screen.getByRole('complementary', { name: 'Hauptnavigation' });
const heading = (name: string) => screen.findByRole('heading', { name });

describe.each(['Web', 'Desktop'])('RouteComponent (%s)', (platform) => {
  beforeEach(() => {
    if (platform === 'Desktop') vi.stubGlobal('__TAURI__', {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the sidebar mounted between protected and public routes', async () => {
    const { user } = renderAt('/workplace', true);
    await heading('Workplace');
    const before = sidebar();

    await user.click(screen.getByRole('link', { name: 'zum Dokument' }));
    await heading('Dokument');
    expect(sidebar()).toBe(before);

    await user.click(screen.getByRole('link', { name: 'zu Projekten' }));
    await heading('Projekte');
    expect(sidebar()).toBe(before);
  });

  it('starts the next page with fresh state and a fresh scroll container', async () => {
    const { user } = renderAt('/workplace', true);
    await heading('Workplace');
    await user.click(screen.getByRole('button', { name: 'Zähler 0' }));
    expect(screen.getByRole('button', { name: 'Zähler 1' })).toBeInTheDocument();
    const main = screen.getByRole('main');

    await user.click(screen.getByRole('link', { name: 'zum Dokument' }));
    await heading('Dokument');
    expect(screen.getByRole('button', { name: 'Zähler 0' })).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toBe(main);
  });

  it('sends guests from a protected route to the login, with the way back', async () => {
    renderAt('/workplace?typ=doc', false);
    await waitFor(() =>
      expect(screen.getByLabelText('Adresse')).toHaveTextContent(
        `/login?redirectTo=${encodeURIComponent('/workplace?typ=doc')}`
      )
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('sends guests who come from a public page to the login as well', async () => {
    const { user } = renderAt('/office/a', false);
    await heading('Dokument');
    await user.click(screen.getByRole('link', { name: 'zum Workplace' }));
    expect(await screen.findByLabelText('Adresse')).toHaveTextContent(
      '/login?redirectTo=%2Fworkplace'
    );
  });

  it('shows neither page nor sidebar on a protected route while the session is unknown', () => {
    renderAt('/workplace', null);
    expect(screen.getByRole('status', { name: 'Wird geladen' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('sends members from the startpage on, and shows it to guests', async () => {
    const { unmount } = renderAt('/startseite', false);
    await heading('Startseite');
    unmount();

    renderAt('/startseite', true);
    // Web: /start (not a route here); desktop: the Workplace.
    if (platform === 'Desktop') await heading('Workplace');
    else expect(await screen.findByLabelText('Adresse')).toHaveTextContent('/start');
  });
});
