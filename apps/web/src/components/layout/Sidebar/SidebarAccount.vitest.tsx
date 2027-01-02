import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { renderWithProviders } from '../../../test-utils';

import SidebarAccount from './SidebarAccount';

vi.mock('../../../features/notifications/hooks/useNotifications', () => ({
  useNotifications: () => ({ data: [{ id: 'n1' }], hasNextPage: false }),
}));
vi.mock('../../../features/profile/hooks/useProfileData', () => ({
  useProfile: () => ({ data: null }),
}));
vi.mock('../../../features/notifications/components/NotificationList', () => ({
  default: () => <p>notification list</p>,
}));

describe('SidebarAccount notifications', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'u1', email: 'u1@example.org' } as never });
  });

  // The list is a lazy chunk since #5891: it has to arrive when the popover opens.
  it('loads the notification list when the bell opens', async () => {
    renderWithProviders(<SidebarAccount sidebarExpanded />);
    expect(screen.queryByText('notification list')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Benachrichtigungen: 1 ungelesen' }));
    expect(await screen.findByText('notification list')).toBeInTheDocument();
  });
});

describe('SidebarAccount menu', () => {
  it.each([true, false])('offers „Next“ to admins only (admin: %s)', async (is_admin) => {
    useAuthStore.setState({ user: { id: 'u1', email: 'u1@example.org', is_admin } as never });
    renderWithProviders(<SidebarAccount sidebarExpanded />);
    await userEvent.click(screen.getByRole('button', { name: /Konto/ }));
    expect(await screen.findByRole('menuitem', { name: 'Papierkorb' })).toBeInTheDocument();
    expect(screen.queryAllByRole('menuitem', { name: 'Next' })).toHaveLength(is_admin ? 1 : 0);
  });
});
