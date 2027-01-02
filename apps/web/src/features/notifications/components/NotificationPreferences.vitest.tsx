import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import NotificationPreferences from './NotificationPreferences';

const gate = vi.hoisted(() => ({ mayUse: false }));
vi.mock('@/config/adminToolsGate', () => ({ useMayUseTool: () => gate.mayUse }));

vi.mock('@gruenerator/shared/notifications', () => ({
  useNotificationPreferences: () => ({ data: undefined, isLoading: false }),
  useApplyNotificationLevel: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateNotificationChannels: () => ({ mutateAsync: vi.fn() }),
}));

describe('NotificationPreferences', () => {
  it.each([
    [false, 0],
    [true, 1],
  ])('with access %s names the Mail-Eingang %i times', async (mayUse, rows) => {
    gate.mayUse = mayUse;
    render(<NotificationPreferences onErrorMessage={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole('switch', { name: 'Experteneinstellungen' }));

    expect(screen.queryAllByText('Neue Mail im Mail-Eingang')).toHaveLength(rows);
  });
});
