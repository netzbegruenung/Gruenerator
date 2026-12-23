import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDesktopUpdateStore } from '../../../stores/desktopUpdateStore';

import { UpdateNotification } from './UpdateNotification';

const loadNewFrontend = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../../utils/desktopFrontendUpdater', () => ({ loadNewFrontend }));
vi.mock('../../../utils/desktopUpdater', () => ({ initAutoUpdater: vi.fn() }));
vi.mock('../../../utils/platform', () => ({ isDesktopApp: () => true }));

const store = useDesktopUpdateStore.getState();

describe('UpdateNotification for a new frontend', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.reset();
    store.setNewFrontendReady(true);
  });

  it('offers to reload and does nothing on its own', async () => {
    render(<UpdateNotification />);
    expect(screen.getByRole('status')).toHaveTextContent('Neue Version verfügbar');
    expect(loadNewFrontend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(loadNewFrontend).toHaveBeenCalledOnce();
  });

  it('goes away on "Später"', async () => {
    render(<UpdateNotification />);
    await userEvent.click(screen.getByRole('button', { name: 'Später' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('gives way to an update of the app itself', () => {
    store.setStatus('downloading');
    render(<UpdateNotification />);
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });
});
