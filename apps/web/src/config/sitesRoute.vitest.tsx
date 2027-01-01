import { Suspense, type ComponentType } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../stores/authStore';
import { renderWithProviders, screen } from '../test-utils';

import { routes } from './routes';

vi.mock('../features/next/useEarlyAccess', async (original) => ({
  ...(await original<object>()),
  useEarlyAccess: () => ({ data: undefined, isLoading: false }),
}));

const setUser = (user: Record<string, unknown> | null) =>
  useAuthStore.setState({ user: user as never });

function Where() {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

const renderSitesRoute = () => {
  const Component = routes.find((r) => r.path === '/sites')?.component as ComponentType;
  renderWithProviders(
    <Suspense fallback={null}>
      <Routes>
        <Route path="/sites" element={<Component />} />
        <Route path="/workplace" element={<Where />} />
      </Routes>
    </Suspense>,
    { route: '/sites' }
  );
};

beforeEach(() => setUser(null));

describe('/sites route gate', () => {
  it('shows the not-found page when the account is not unlocked', async () => {
    setUser({ id: 'u', sites_unlocked: null });
    renderSitesRoute();
    expect(await screen.findByText('Seite nicht gefunden')).toBeTruthy();
    expect(screen.queryByText(/workplace/)).toBeNull();
  });

  it('sends an unlocked account to the Workplace, filtered to websites', async () => {
    setUser({ id: 'u', sites_unlocked: true });
    renderSitesRoute();
    expect(await screen.findByText('/workplace?typ=site')).toBeTruthy();
  });
});
