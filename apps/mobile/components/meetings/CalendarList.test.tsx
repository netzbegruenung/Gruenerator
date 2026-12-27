/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus, Text } from 'react-native';

import { actionUrlToRoute } from '../../utils/actionUrl';

import { CalendarList } from './CalendarList';

const mockPush = jest.fn();
const mockFocus = new Set<() => void>();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    mockFocus.add(effect);
  },
}));
jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: 'de-DE' }) }));

const ENTRY: CalendarEntry = {
  id: 'poll:1',
  source: 'poll',
  title: 'Vorstandssitzung',
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T19:00:00.000Z',
  path: '/termine/tok',
  calendarId: null,
  editable: false,
};

const get = jest.fn<(request: unknown) => Promise<unknown>>();
const project = jest.fn<(request: unknown) => Promise<unknown>>();

async function mount(groupId: string | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <CalendarList header={<Text>Reiter</Text>} groupId={groupId} />
    </QueryClientProvider>
  );
}

function answer(over: Partial<CalendarView>) {
  get.mockResolvedValue({
    status: 200,
    body: { entries: [], unavailable: [], connected: [], ...over },
  });
}

const EMPTY = 'Keine Termine in den nächsten sechs Wochen.';
const FAILED = 'Der Kalender konnte nicht geladen werden.';

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus.clear();
  // Timers too: the list renders its cells later, which has to happen inside `act`.
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2027-01-12T08:00:00.000Z'));
  (getContractsClient as jest.Mock).mockReturnValue({ calendar: { get, project } });
});
afterEach(async () => {
  await act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

describe('CalendarList', () => {
  it('asks for six weeks and lists them under their days', async () => {
    answer({
      entries: [
        ENTRY,
        {
          ...ENTRY,
          id: 'card:1',
          source: 'card',
          title: 'Antrag',
          allDay: true,
          start: '2027-01-13',
          end: '2027-01-14',
        },
      ],
    });
    await mount();
    expect(await screen.findByText('Dienstag, 12. Januar')).toBeTruthy();
    expect(screen.getByText('Mittwoch, 13. Januar')).toBeTruthy();
    expect(screen.getByText('Ganztägig · Aufgabe')).toBeTruthy();
    expect(get).toHaveBeenCalledWith({ query: { from: '2027-01-12', to: '2027-02-23' } });
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it.each([
    ['recording', '/meetings/abcd23'],
    ['poll', '/termine/tok'],
    ['card', '/boards/b1?card=c1'],
  ] as const)('opens the %s behind an entry', async (source, path) => {
    answer({ entries: [{ ...ENTRY, source, path }] });
    await mount();
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Vorstandssitzung, 18:00–20:00, / })
    );
    expect(mockPush).toHaveBeenCalledWith(actionUrlToRoute(path));
  });

  it.each([
    ['google-calendar', 'Google Kalender'],
    ['microsoft-calendar', 'Outlook'],
    ['subscription', 'Abonnierter Kalender'],
    // A source a newer server knows and the installed app does not.
    ['holiday', 'Kalender'],
  ])('names the source of a %s entry and opens nothing', async (source, name) => {
    answer({ entries: [{ ...ENTRY, source: source as CalendarEntry['source'], path: null }] });
    await mount();
    expect(await screen.findByLabelText(`Vorstandssitzung, 18:00–20:00, ${name}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Vorstandssitzung/ })).toBeNull();
  });

  it('names a source it cannot read, and does not call the calendar empty', async () => {
    answer({ unavailable: ['microsoft-calendar'] });
    await mount();
    expect(
      await screen.findByText('Outlook ist gerade nicht lesbar. Termine von dort fehlen.')
    ).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('reads a source it does not know as missing, not as nothing', async () => {
    answer({ unavailable: ['holiday' as CalendarEntry['source']] });
    await mount();
    expect(
      await screen.findByText('Ein Kalender ist gerade nicht lesbar. Termine von dort fehlen.')
    ).toBeTruthy();
  });

  it('says that the calendar could not be loaded, and nothing about it being empty', async () => {
    get.mockResolvedValue({ status: 500, body: {} });
    await mount();
    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  const TOMORROW = new Date('2027-01-13T08:00:00.000Z');
  const NEXT_RANGE = { query: { from: '2027-01-13', to: '2027-02-24' } };

  it('moves on to the new day on the way back to the screen', async () => {
    answer({ entries: [ENTRY] });
    await mount();
    expect(await screen.findByText('Vorstandssitzung')).toBeTruthy();

    jest.setSystemTime(TOMORROW);
    await act(() => mockFocus.forEach((effect) => effect()));

    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText('Vorstandssitzung')).toBeNull();
    expect(get).toHaveBeenLastCalledWith(NEXT_RANGE);
  });

  it('does the same when the app comes to the front, and loads again', async () => {
    // React Native's own mock keeps what was subscribed.
    const toFront = () =>
      act(() =>
        jest
          .mocked(AppState.addEventListener)
          .mock.calls.forEach(([, listener]) => listener('active' as AppStateStatus))
      );
    answer({ entries: [ENTRY] });
    await mount();
    expect(await screen.findByText('Vorstandssitzung')).toBeTruthy();

    const before = get.mock.calls.length;
    await toFront();
    await act(() => jest.runOnlyPendingTimers());
    expect(get.mock.calls.length).toBeGreaterThan(before);

    jest.setSystemTime(TOMORROW);
    await toFront();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(get).toHaveBeenLastCalledWith(NEXT_RANGE);
  });

  it('asks for the calendar of a project', async () => {
    project.mockResolvedValue({
      status: 200,
      body: { entries: [ENTRY], unavailable: [], connected: null },
    });
    await mount('ortsverband-abcd23');
    expect(await screen.findByText('Vorstandssitzung')).toBeTruthy();
    expect(project).toHaveBeenCalledWith({
      params: { groupId: 'ortsverband-abcd23' },
      query: { from: '2027-01-12', to: '2027-02-23' },
    });
    expect(get).not.toHaveBeenCalled();
  });

  it('says that there is no such project, not that it could not be loaded', async () => {
    project.mockResolvedValue({ status: 404, body: { error: 'Projekt nicht gefunden.' } });
    await mount('g1');
    expect(await screen.findByText('Projekt nicht gefunden.')).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it('says that there is nothing coming, without what has ended', async () => {
    answer({
      entries: [{ ...ENTRY, start: '2027-01-12T05:00:00.000Z', end: '2027-01-12T06:00:00.000Z' }],
    });
    await mount();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText('Vorstandssitzung')).toBeNull();
  });
});
