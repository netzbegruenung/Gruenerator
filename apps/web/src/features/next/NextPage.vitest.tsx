import { beforeEach, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { renderWithProviders, screen } from '../../test-utils';

import NextPage from './NextPage';

const list = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock('@gruenerator/shared/api', async (original) => ({
  ...(await original<object>()),
  getContractsClient: () => ({ earlyAccess: { list } }),
}));
vi.mock('./NextView', () => ({
  default: () => <p>Vorabzugang</p>,
  NextScene: () => null,
}));

const signIn = (isAdmin: boolean) =>
  useAuthStore.setState({ user: { id: 'u', is_admin: isAdmin } as never });

beforeEach(() => {
  list.mockReset().mockResolvedValue({
    status: 200,
    body: { entries: [{ feature: 'kalender', status: 'granted' }], offered: ['kalender'] },
  });
});

it('opens for instance admins', async () => {
  signIn(true);
  renderWithProviders(<NextPage />);
  expect(await screen.findByText('Vorabzugang')).toBeInTheDocument();
});

it('is not found for everybody else, unlocked or not', async () => {
  signIn(false);
  renderWithProviders(<NextPage />);
  expect(await screen.findByText('Seite nicht gefunden')).toBeInTheDocument();
  expect(screen.queryByText('Vorabzugang')).toBeNull();
});
