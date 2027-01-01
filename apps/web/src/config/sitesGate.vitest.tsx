import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../stores/authStore';
import { renderWithProviders, screen } from '../test-utils';

import { isSitesPath, useCanSeeSites, withSitesGate } from './sitesGate';

const list = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock('@gruenerator/shared/api', async (original) => ({
  ...(await original<object>()),
  getContractsClient: () => ({ earlyAccess: { list } }),
}));

const Page = withSitesGate(() => <p>Sites-Inhalt</p>);
const setUser = (user: Record<string, unknown> | null) =>
  useAuthStore.setState({ user: user as never });

const Answer = () => <p>{useCanSeeSites() ? 'ja' : 'nein'}</p>;
const withEntries = (entries: unknown[]) =>
  list.mockResolvedValue({ status: 200, body: { entries, offered: [] } });

beforeEach(() => {
  setUser(null);
  list.mockReset();
  withEntries([]);
});

describe('sites gate', () => {
  it.each([
    ['true', { id: 'u', sites_unlocked: true }, true],
    ['false', { id: 'u', sites_unlocked: false }, false],
    ['null', { id: 'u', sites_unlocked: null }, false],
    ['admin without unlock', { id: 'u', sites_unlocked: false, is_admin: true }, true],
    ['admin, field missing', { id: 'u', is_admin: true }, true],
    ['non-admin without unlock', { id: 'u', sites_unlocked: false, is_admin: false }, false],
    ['missing field', { id: 'u' }, false],
    ['no user', null, false],
  ])('useCanSeeSites with %s', (_label, user, expected) => {
    setUser(user);
    renderWithProviders(<Answer />);
    expect(screen.getByText(expected ? 'ja' : 'nein')).toBeTruthy();
  });

  it('shows the not-found page to non-entitled accounts', async () => {
    setUser({ id: 'u', sites_unlocked: false });
    renderWithProviders(<Page />);
    expect(await screen.findByText('Seite nicht gefunden')).toBeTruthy();
    expect(screen.queryByText('Sites-Inhalt')).toBeNull();
  });

  it('renders the page for unlocked accounts', () => {
    setUser({ id: 'u', sites_unlocked: true });
    renderWithProviders(<Page />);
    expect(screen.getByText('Sites-Inhalt')).toBeTruthy();
  });

  it('opens right after the unlock on „Next“, before the session knows', async () => {
    withEntries([{ feature: 'sites', status: 'granted' }]);
    setUser({ id: 'u', sites_unlocked: null });
    renderWithProviders(<Page />);
    expect(screen.queryByText('Seite nicht gefunden')).toBeNull();
    expect(await screen.findByText('Sites-Inhalt')).toBeTruthy();
  });

  it('closes when the server takes the access back, whatever the session says', async () => {
    setUser({ id: 'u', sites_unlocked: true });
    renderWithProviders(<Page />);
    expect(await screen.findByText('Seite nicht gefunden')).toBeTruthy();
  });

  it('matches only the /sites path segment', () => {
    expect(isSitesPath('/sites')).toBe(true);
    expect(isSitesPath('/sites/x')).toBe(true);
    expect(isSitesPath('/sitesfoo')).toBe(false);
  });
});
