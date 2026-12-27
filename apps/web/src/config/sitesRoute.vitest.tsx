import { render, screen } from '@testing-library/react';
import { Suspense, type ComponentType } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAuthStore } from '../stores/authStore';

import { routes } from './routes';

const setUser = (user: Record<string, unknown> | null) =>
  useAuthStore.setState({ user: user as never });

function Where() {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

const renderSitesRoute = () => {
  const Component = routes.find((r) => r.path === '/sites')?.component as ComponentType;
  render(
    <MemoryRouter initialEntries={['/sites']}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/sites" element={<Component />} />
          <Route path="/workplace" element={<Where />} />
        </Routes>
      </Suspense>
    </MemoryRouter>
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
