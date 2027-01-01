/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';

import { FriendSettingsDetail } from './FriendSettingsDetail';

import type { FriendSettingsResponse } from '@gruenerator/contracts';
import type { ReactNode } from 'react';

const mockRequestFriendVisitNow = jest.fn();
jest.mock('@gruenerator/chat', () => ({
  requestFriendVisitNow: () => mockRequestFriendVisitNow(),
}));
jest.mock('../../services/webOrigin', () => ({ WEB_ORIGIN: 'https://web.test' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@gruenerator/shared/api', () => ({
  getContractsClient: jest.fn(),
  ApiError: class ApiError extends Error {},
}));

const getSettings = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const settings = jest.fn<(...args: unknown[]) => Promise<unknown>>();
(getContractsClient as jest.Mock).mockReturnValue({ friends: { getSettings, settings } });

const BODY: FriendSettingsResponse = {
  proactive: true,
  email: false,
  sharepic: false,
  runHour: null,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram'],
  tone: 'locker',
  postsFor: null,
  account: null,
  readBoards: false,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
  pausedReason: null,
  suggestions: { landesverband: 'BY', postsFor: ['Ortsverband Alfter'] },
  project: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Ratsfraktion Hennef',
    canEditDefaults: false,
    defaults: { postsFor: 'Grüne Hennef', account: '@gruene_hennef', landesverband: 'NRW' },
  },
  projectOptions: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Ratsfraktion Hennef' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'OV Alfter' },
  ],
};

describe('FriendSettingsDetail', () => {
  let client: QueryClient;
  const openPane = jest.fn();
  const picked = jest.fn();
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
    getSettings.mockReset();
    settings.mockReset();
    openPane.mockReset();
    picked.mockReset();
    getSettings.mockResolvedValue({ status: 200, body: BODY });
  });

  afterEach(() => client.clear());

  it('shows the project and where empty fields take their value from', async () => {
    await render(
      <FriendSettingsDetail friendId="social" onOpenPane={openPane} onPicked={picked} />,
      { wrapper }
    );

    expect(await screen.findByText('Ratsfraktion Hennef')).toBeTruthy();
    expect(screen.getByText('Leer: „Grüne Hennef“ aus dem Projekt')).toBeTruthy();
    expect(screen.getByText('Leer: „@gruene_hennef“ aus dem Projekt')).toBeTruthy();
    expect(screen.getByText('Nordrhein-Westfalen · aus dem Projekt')).toBeTruthy();
  });

  it('saves a switch as a partial patch', async () => {
    settings.mockResolvedValue({ status: 200, body: { ...BODY, sharepic: true } });
    await render(
      <FriendSettingsDetail friendId="social" onOpenPane={openPane} onPicked={picked} />,
      { wrapper }
    );

    await screen.findByText('Ratsfraktion Hennef');
    await fireEvent(screen.getByLabelText('Sharepic-Entwurf mitschicken'), 'valueChange', true);

    await waitFor(() =>
      expect(settings).toHaveBeenCalledWith({
        params: { friendId: 'social' },
        body: { sharepic: true },
      })
    );
  });

  it('links another project from its picker page and goes back', async () => {
    settings.mockResolvedValue({ status: 200, body: BODY });
    await render(
      <FriendSettingsDetail
        friendId="social"
        pane="projekt"
        onOpenPane={openPane}
        onPicked={picked}
      />,
      { wrapper }
    );

    await fireEvent.press(await screen.findByText('OV Alfter'));

    await waitFor(() =>
      expect(settings).toHaveBeenCalledWith({
        params: { friendId: 'social' },
        body: { projectId: '22222222-2222-4222-8222-222222222222' },
      })
    );
    expect(picked).toHaveBeenCalled();
  });

  it('adds a folder on its page and stays there', async () => {
    const body = {
      ...BODY,
      cloudFolders: [{ connectionId: 'w1', path: '' }],
      sources: {
        cloudFolders: [
          { connectionId: 'w1', path: '', label: 'Kampagne' },
          { connectionId: 'od', path: 'Presse', label: 'OneDrive: Presse' },
        ],
        calendarConnected: false,
        connectors: [],
      },
    };
    getSettings.mockResolvedValue({ status: 200, body });
    settings.mockResolvedValue({ status: 200, body });
    await render(
      <FriendSettingsDetail
        friendId="social"
        pane="ordner"
        onOpenPane={openPane}
        onPicked={picked}
      />,
      { wrapper }
    );

    await screen.findByText('Kampagne');
    await fireEvent.press(screen.getByText('OneDrive: Presse'));

    await waitFor(() =>
      expect(settings).toHaveBeenCalledWith({
        params: { friendId: 'social' },
        body: {
          cloudFolders: [
            { connectionId: 'w1', path: '' },
            { connectionId: 'od', path: 'Presse' },
          ],
        },
      })
    );
    expect(picked).not.toHaveBeenCalled();
  });

  it('renders the text settings inside a list group', async () => {
    await render(
      <FriendSettingsDetail friendId="social" onOpenPane={openPane} onPicked={picked} />,
      { wrapper }
    );

    const group = await screen.findByTestId('friend-text-settings');
    expect(within(group).getByLabelText('Wofür postest du?')).toBeTruthy();
    expect(within(group).getByLabelText('Dein Account')).toBeTruthy();
  });

  it('fills the field from a suggestion chip', async () => {
    settings.mockResolvedValue({ status: 200, body: { ...BODY, postsFor: 'Ortsverband Alfter' } });
    await render(
      <FriendSettingsDetail friendId="social" onOpenPane={openPane} onPicked={picked} />,
      { wrapper }
    );

    await fireEvent.press(await screen.findByRole('radio', { name: 'Ortsverband Alfter' }));

    await waitFor(() =>
      expect(settings).toHaveBeenCalledWith({
        params: { friendId: 'social' },
        body: { postsFor: 'Ortsverband Alfter' },
      })
    );
  });
});

const GROALA: FriendSettingsResponse = {
  friendId: 'assistenz',
  proactive: false,
  email: false,
  push: true,
  runHour: null,
  weekdays: [1, 2, 3, 4, 5],
  tone: 'locker',
  readBoards: true,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
  lagebild: true,
  partyNews: true,
  recap: true,
  pausedReason: null,
  sources: { cloudFolders: [], calendarConnected: false, connectors: [] },
};

describe('FriendSettingsDetail: Groala', () => {
  let client: QueryClient;
  const openPane = jest.fn();
  const picked = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const show = (pane?: 'uhrzeit' | 'wochentage') =>
    render(
      <FriendSettingsDetail
        friendId="assistenz"
        pane={pane}
        onOpenPane={openPane}
        onPicked={picked}
      />,
      { wrapper }
    );
  const serve = (over: Partial<FriendSettingsResponse> = {}) => {
    let current = { ...GROALA, ...over } as FriendSettingsResponse;
    getSettings.mockResolvedValue({ status: 200, body: current });
    settings.mockImplementation((...args) => {
      const [{ body }] = args as [{ body: object }];
      current = { ...current, ...body } as FriendSettingsResponse;
      return Promise.resolve({ status: 200, body: current });
    });
  };

  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { gcTime: Infinity },
      },
    });
    getSettings.mockReset();
    settings.mockReset();
    openPane.mockReset();
    picked.mockReset();
    mockRequestFriendVisitNow.mockClear();
  });

  afterEach(() => client.clear());

  it('zeigt Groalas Zeilen in der Reihenfolge des Entwurfs', async () => {
    serve({ proactive: true });
    await show();
    await screen.findByText('Meldet sich Mo–Fr ab 7 Uhr');

    const shown = JSON.stringify(screen.toJSON());
    const order = [
      'Tagesbriefing',
      'Uhrzeit',
      'Wochentage',
      'Push aufs Handy',
      'Auch per Mail',
      'Boards und Projekte',
      'Kalender',
      'Ordner',
      'Lage des Tages',
      'Neues von den Grünen',
      'Rückblick und Vorschläge',
      'Ton',
      'Konnektor im Chat',
    ].map((title) => shown.indexOf(`"children":["${title}"]`));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('fragt nach dem Einschalten sofort nach dem Briefing', async () => {
    serve();
    await show();

    await fireEvent(await screen.findByLabelText('Tagesbriefing'), 'valueChange', true);

    await waitFor(() => expect(mockRequestFriendVisitNow).toHaveBeenCalledTimes(1));
    expect(settings).toHaveBeenCalledWith({
      params: { friendId: 'assistenz' },
      body: { proactive: true },
    });
  });

  it('bietet 5 bis 19 Uhr an', async () => {
    serve({ proactive: true });
    await show('uhrzeit');

    expect(await screen.findByText('Ab 5 Uhr')).toBeTruthy();
    expect(screen.getByText('Ab 19 Uhr')).toBeTruthy();
    expect(screen.queryByText('Ab 4 Uhr')).toBeNull();
  });

  it('lässt den letzten Wochentag nicht abwählen', async () => {
    serve({ proactive: true, weekdays: [1] });
    await show('wochentage');

    await fireEvent.press(await screen.findByText('Montag'));
    await fireEvent.press(screen.getByText('Dienstag'));

    await waitFor(() => expect(settings).toHaveBeenCalled());
    expect(settings.mock.calls).toEqual([
      [{ params: { friendId: 'assistenz' }, body: { weekdays: [1, 2] } }],
    ]);
  });

  it('sperrt den Kalender ohne Verbindung und verlinkt die Konnektoren', async () => {
    serve({ proactive: true });
    await show();

    const calendar = await screen.findByLabelText('Kalender');
    expect(calendar.props.disabled).toBe(true);
    await fireEvent.press(screen.getByText('Kalender verbinden'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      'https://web.test/settings/konnektoren'
    );
  });
});
