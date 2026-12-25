import { Announcer } from '@gruenerator/ui';
import { act, render, screen, waitFor } from '@testing-library/react';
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
    expect(screen.getByText('Neue Version verfügbar')).toBeVisible();
    expect(loadNewFrontend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(loadNewFrontend).toHaveBeenCalledOnce();
  });

  it('goes away on "Später"', async () => {
    render(<UpdateNotification />);
    await userEvent.click(screen.getByRole('button', { name: 'Später' }));
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });

  it('is announced when it appears', async () => {
    store.setNewFrontendReady(false);
    render(
      <>
        <Announcer />
        <UpdateNotification />
      </>
    );
    act(() => store.setNewFrontendReady(true));
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent(
        'Neue Version verfügbar'
      )
    );
  });

  it('gives way to an update of the app itself', () => {
    store.setStatus('downloading');
    render(<UpdateNotification />);
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });
});

describe('UpdateNotification for an app update', () => {
  beforeEach(() => store.reset());

  it('shows the progress only of a download someone asked for', () => {
    useDesktopUpdateStore.setState({ status: 'downloading', isBackgroundUpdate: true });
    render(<UpdateNotification />);
    expect(screen.queryByText(/Update wird heruntergeladen/)).toBeNull();

    act(() => useDesktopUpdateStore.setState({ isBackgroundUpdate: false }));
    expect(screen.getByText(/Update wird heruntergeladen/)).toBeVisible();
  });

  it('offers a background download once it is ready', () => {
    useDesktopUpdateStore.setState({ status: 'ready', isBackgroundUpdate: true });
    render(<UpdateNotification />);
    expect(screen.getByRole('button', { name: 'Jetzt neu starten' })).toBeVisible();
  });
});
