/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { lightTheme } from '../../theme/colors';

import { FriendsSection } from './FriendsSection';

import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));

const list = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const thread = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const settings = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ friends: { list, thread, settings } });

const summary = (unread: boolean) => ({
  id: 'social',
  threadId: 't1',
  slugSuffix: 'abc123',
  threadTitle: 'Social Media',
  unread,
  lastMessageAt: null,
});

describe('FriendsSection', () => {
  let client: QueryClient;
  const onOpen = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { gcTime: Infinity },
      },
    });
    list.mockReset();
    thread.mockReset();
    settings.mockReset();
    onOpen.mockReset();
  });

  afterEach(() => client.clear());

  it('lists the friends and opens the ensured thread with the friend agent', async () => {
    list.mockResolvedValue({ status: 200, body: { friends: [summary(true)] } });
    thread.mockResolvedValue({
      status: 200,
      body: { threadId: 'thread-uuid', slugSuffix: 'abc123', threadTitle: 'Social Media' },
    });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    const row = await screen.findByLabelText('Social Media, neue Nachricht');
    await fireEvent.press(row);

    await waitFor(() =>
      expect(onOpen).toHaveBeenCalledWith({
        threadId: 'thread-uuid',
        agentId: 'gruenerator-friend-social',
      })
    );
    expect(thread).toHaveBeenCalledWith({ params: { friendId: 'social' } });
  });

  it('shows no unread marker when nothing new has been written', async () => {
    list.mockResolvedValue({ status: 200, body: { friends: [summary(false)] } });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    expect(await screen.findByLabelText('Social Media')).toBeTruthy();
    expect(screen.queryByLabelText('Social Media, neue Nachricht')).toBeNull();
  });

  it('renders nothing when the list answers 404 (no access)', async () => {
    list.mockResolvedValue({ status: 404, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByText('Friends')).toBeNull();
    expect(screen.queryByLabelText('Social Media')).toBeNull();
  });

  it('caches "no access" as data instead of an error', async () => {
    list.mockResolvedValue({ status: 404, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await waitFor(() => expect(client.getQueryState(['friends'])?.status).toBe('success'));
    expect(client.getQueryData(['friends'])).toBeNull();
  });

  it('tells the person when the thread cannot be opened', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    list.mockResolvedValue({ status: 200, body: { friends: [summary(false)] } });
    thread.mockResolvedValue({ status: 500, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await fireEvent.press(await screen.findByLabelText('Social Media'));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Friend konnte nicht geöffnet werden',
        'Bitte versuch es gleich noch einmal.'
      )
    );
    expect(onOpen).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('names a friend that paused itself and switches it back on', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    list.mockResolvedValue({
      status: 200,
      body: { friends: [{ ...summary(false), proactive: false, pausedReason: 'failures' }] },
    });
    settings.mockResolvedValue({ status: 200, body: { proactive: true, pausedReason: null } });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    expect(await screen.findByLabelText('Social Media, gestört')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Einstellungen von Social Media'));

    expect(alert).toHaveBeenCalledWith(
      'Social Media meldet sich von selbst',
      'Pausiert: das Nachsehen ist mehrmals fehlgeschlagen.',
      expect.any(Array)
    );
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    const action = buttons.find((b) => b.text === 'Wieder einschalten');
    await act(async () => {
      action?.onPress?.();
    });

    await waitFor(() =>
      expect(settings).toHaveBeenCalledWith({
        params: { friendId: 'social' },
        body: { proactive: true },
      })
    );
    // The switch refetches the list; let it land before the test ends.
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    alert.mockRestore();
  });

  it('offers to switch a running friend off', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    list.mockResolvedValue({ status: 200, body: { friends: [summary(false)] } });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await fireEvent.press(await screen.findByLabelText('Einstellungen von Social Media'));

    const buttons = alert.mock.calls[0]?.[2] ?? [];
    expect(buttons.map((b) => b.text)).toEqual(['Abbrechen', 'Ausschalten']);
    alert.mockRestore();
  });
});
