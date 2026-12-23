import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import HomeRedirect from '../../components/routing/HomeRedirect';
import { useDesktopTabsStore } from '../../stores/desktopTabsStore';
import { axe, render, renderWithProviders, screen } from '../../test-utils';
import LoginPage from '../auth/pages/LoginPage';

import { FirstRunWizard } from './components/FirstRunWizard';

vi.mock('../../hooks/useAuth', () => ({
  authStatusQueryOptions: { queryKey: ['authStatus'], queryFn: () => new Promise(() => {}) },
  useInstantAuth: () => ({ setLoginIntent: vi.fn() }),
}));

function Where() {
  const { pathname } = useLocation();
  return <output aria-label="Adresse">{pathname}</output>;
}

function renderAt(route: string, isAuthenticated: boolean) {
  const client = new QueryClient();
  client.setQueryData(['authStatus'], { isAuthenticated });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/" element={<HomeRedirect>Gast</HomeRedirect>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

beforeEach(() => vi.stubGlobal('__TAURI__', {}));
afterEach(() => vi.unstubAllGlobals());

describe('Start der Desktop-App', () => {
  it('öffnet angemeldet den Workplace, auch in neuen Tabs', async () => {
    renderAt('/', true);
    expect(await screen.findByLabelText('Adresse')).toHaveTextContent('/workplace');
    expect(useDesktopTabsStore.getState().tabs[0]).toMatchObject({
      route: '/workplace',
      title: 'Workplace',
    });
  });

  it('bleibt im Web bei /start', async () => {
    vi.unstubAllGlobals();
    renderAt('/', true);
    expect(await screen.findByLabelText('Adresse')).toHaveTextContent('/start');
  });

  it('verlässt die Login-Seite, sobald die Anmeldung im Browser ankommt', async () => {
    const client = renderAt('/login', false);
    expect(screen.getByRole('heading', { name: 'Willkommen zurück!' })).toBeInTheDocument();
    act(() => void client.setQueryData(['authStatus'], { isAuthenticated: true }));
    expect(await screen.findByLabelText('Adresse')).toHaveTextContent('/workplace');
  });
});

describe('FirstRunWizard', () => {
  it('führt durch die Schritte, merkt sich das Design und endet vor der Anmeldung', async () => {
    const onComplete = vi.fn();
    const { container, user } = renderWithProviders(<FirstRunWizard onComplete={onComplete} />);
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Weiter' }));
    await user.click(screen.getByRole('button', { name: 'Dunkel' }));
    expect(screen.getByRole('button', { name: 'Dunkel' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('themePreference')).toContain('dark');
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Zur Anmeldung' }));
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
