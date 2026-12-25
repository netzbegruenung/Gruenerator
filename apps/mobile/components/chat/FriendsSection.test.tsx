/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { lightTheme } from '../../theme/colors';

import { openFriendSettings } from '../settings/openSettings';

import { FriendsSection } from './FriendsSection';

import type { ReactNode } from 'react';

jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('../settings/openSettings', () => ({ openFriendSettings: jest.fn() }));

const list = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const thread = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ friends: { list, thread } });

const summary = (unread: boolean) => ({
  id: 'social',
  threadId: 't1',
  slugSuffix: 'abc123',
  threadTitle: 'Soli',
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
    onOpen.mockReset();
  });

  afterEach(() => client.clear());

  it('lists the friends and opens the ensured thread with the friend agent', async () => {
    list.mockResolvedValue({ status: 200, body: { friends: [summary(true)] } });
    thread.mockResolvedValue({
      status: 200,
      body: { threadId: 'thread-uuid', slugSuffix: 'abc123', threadTitle: 'Soli' },
    });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    const row = await screen.findByLabelText('Soli, Social-Media-Friend, neue Nachricht');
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

    expect(await screen.findByLabelText('Soli, Social-Media-Friend')).toBeTruthy();
    expect(screen.queryByLabelText('Soli, Social-Media-Friend, neue Nachricht')).toBeNull();
  });

  it('renders nothing when the list answers 404 (no access)', async () => {
    list.mockResolvedValue({ status: 404, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByText('Friends')).toBeNull();
    expect(screen.queryByLabelText('Soli, Social-Media-Friend')).toBeNull();
  });

  it('zeichnet nur Friends aus der Antwort', async () => {
    list.mockResolvedValue({ status: 200, body: { friends: [] } });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await waitFor(() => expect(client.getQueryState(['friends'])?.status).toBe('success'));
    expect(screen.queryByText('Friends')).toBeNull();
    expect(screen.queryByLabelText('Soli, Social-Media-Friend')).toBeNull();
    expect(list).toHaveBeenCalledWith({ query: { known: 'social,assistenz' } });
  });

  it('caches "no access" as data instead of an error', async () => {
    list.mockResolvedValue({ status: 404, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await waitFor(() => expect(client.getQueryState(['friends'])?.status).toBe('success'));
    expect(client.getQueryData(['friends'])).toEqual([]);
  });

  it('tells the person when the thread cannot be opened', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    list.mockResolvedValue({ status: 200, body: { friends: [summary(false)] } });
    thread.mockResolvedValue({ status: 500, body: {} });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    await fireEvent.press(await screen.findByLabelText('Soli, Social-Media-Friend'));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Friend konnte nicht geöffnet werden',
        'Bitte versuch es gleich noch einmal.'
      )
    );
    expect(onOpen).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('names a friend that paused itself and opens its settings', async () => {
    list.mockResolvedValue({
      status: 200,
      body: { friends: [{ ...summary(false), proactive: false, pausedReason: 'failures' }] },
    });
    await render(<FriendsSection theme={lightTheme} onOpen={onOpen} />, { wrapper });

    expect(await screen.findByLabelText('Soli, Social-Media-Friend, gestört')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Einstellungen von Soli'));

    expect(openFriendSettings).toHaveBeenCalledWith('social');
  });
});
