/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { useCalendarChoiceStore } from '../../stores/calendarChoiceStore';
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
let mockProjects: { id: string; name: string }[] = [];
jest.mock('@gruenerator/shared/groups', () => ({
  useUserGroups: () => ({ data: mockProjects, isPending: false, isError: false }),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// The gesture asks for the UI runtime, which jest does not have.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
let mockLocale = 'de-DE';
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: mockLocale }) }));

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
const listCalendars = jest.fn<() => Promise<unknown>>();

async function mount(groupId: string | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <GestureHandlerRootView>
      <QueryClientProvider client={client}>
        <CalendarList groupId={groupId} />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function answer(over: Partial<CalendarView>) {
  get.mockResolvedValue({
    status: 200,
    body: { entries: [], unavailable: [], connected: [], subscriptions: [], ...over },
  });
}

/** Answers each request with the entries that fall into its range, as the server does. */
function serve(entries: CalendarEntry[]) {
  get.mockImplementation((request) => {
    const { from, to } = (request as { query: { from: string; to: string } }).query;
    return Promise.resolve({
      status: 200,
      body: {
        entries: entries.filter((e) => e.start.slice(0, 10) >= from && e.start.slice(0, 10) < to),
        unavailable: [],
        connected: [],
        subscriptions: [],
      },
    });
  });
}

const at = (id: string, title: string, day: string): CalendarEntry => ({
  ...ENTRY,
  id,
  title,
  start: `${day}T17:00:00.000Z`,
  end: `${day}T19:00:00.000Z`,
});

const day = (name: RegExp) => screen.getByRole('button', { name });
const title = (name: string) => screen.getByRole('adjustable', { name });
const EMPTY = 'Nichts geplant';
// The grid of January 2027, and six weeks from the 12th.
const GRID = { query: { from: '2026-12-28', to: '2027-02-01' } };
const AHEAD = { query: { from: '2027-01-12', to: '2027-02-23' } };
const FAILED = 'Der Kalender konnte nicht geladen werden.';

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = 'de-DE';
  mockFocus.clear();
  // Timers too: the list renders its cells later, which has to happen inside `act`.
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2027-01-12T08:00:00.000Z'));
  mockProjects = [];
  useCalendarChoiceStore.setState({ hidden: [], projects: [] });
  listCalendars.mockResolvedValue({
    status: 200,
    body: { calendars: [{ id: 'o1', name: 'Vorstand', color: 'red' }] },
  });
  (getContractsClient as jest.Mock).mockReturnValue({
    calendar: { get, project, calendars: { list: listCalendars } },
  });
});
afterEach(async () => {
  await act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

describe('CalendarList', () => {
  it('asks for the grid of the month and six weeks ahead, and lists by day', async () => {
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
    expect(await screen.findByText('Mittwoch, 13. Januar')).toBeTruthy();
    expect(screen.getByText('Dienstag, 12. Januar')).toBeTruthy();
    expect(screen.getByText('Ganztägig · Aufgabe')).toBeTruthy();
    expect(title('Januar 2027')).toBeTruthy();
    expect(get).toHaveBeenCalledWith(GRID);
    expect(get).toHaveBeenCalledWith(AHEAD);
    expect(get).toHaveBeenCalledTimes(2);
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
  const NEXT_AHEAD = { query: { from: '2027-01-13', to: '2027-02-24' } };

  it('moves on to the new day on the way back to the screen', async () => {
    answer({ entries: [ENTRY] });
    await mount();
    expect(await screen.findByText('Vorstandssitzung')).toBeTruthy();

    jest.setSystemTime(TOMORROW);
    await act(() => mockFocus.forEach((effect) => effect()));

    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText('Vorstandssitzung')).toBeNull();
    expect(get).toHaveBeenCalledWith(NEXT_AHEAD);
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
    expect(get).toHaveBeenCalledWith(NEXT_AHEAD);
  });

  it('keeps what is past, and lists from the tapped day on', async () => {
    serve([
      at('poll:past', 'Gestern', '2027-01-11'),
      at('poll:now', 'Heute Abend', '2027-01-12'),
      at('poll:far', 'Im Februar', '2027-02-10'),
    ]);
    await mount();
    expect(await screen.findByText('Heute Abend')).toBeTruthy();
    // Beyond the grid, from the second request.
    expect(screen.getByText('Im Februar')).toBeTruthy();
    expect(screen.queryByText('Gestern')).toBeNull();

    await fireEvent.press(day(/^Montag, 11\. Januar, 1 Eintrag$/));

    expect(screen.getByText('Gestern')).toBeTruthy();
    expect(screen.getByText('Heute Abend')).toBeTruthy();
    expect(day(/^Montag, 11\. Januar/).props.accessibilityState).toEqual({ selected: true });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows an entry of several days on each of them', async () => {
    answer({ entries: [{ ...ENTRY, allDay: true, start: '2027-01-13', end: '2027-01-15' }] });
    await mount();
    expect(await screen.findByText('Vorstandssitzung')).toBeTruthy();

    await fireEvent.press(day(/^Donnerstag, 14\. Januar, 1 Eintrag$/));

    expect(screen.getByText('Vorstandssitzung')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(day(/^Freitag, 15\. Januar, keine Einträge$/)).toBeTruthy();
  });

  it('says that nothing is planned on the tapped day, above what follows', async () => {
    answer({ entries: [at('poll:1', 'Später', '2027-01-20')] });
    await mount();
    expect(await screen.findByText('Später')).toBeTruthy();
    expect(screen.getByText(EMPTY)).toBeTruthy();
  });

  it('claims neither nothing nor a count while it is loading', async () => {
    get.mockReturnValue(new Promise(() => {}));
    await mount();
    expect(screen.getByLabelText('Kalender wird geladen')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(day(/^Mittwoch, 13\. Januar$/)).toBeTruthy();
  });

  it('names each day with its count, today and at most three dots', async () => {
    answer({
      entries: ['a', 'b', 'c', 'd'].map((id) => ({ ...ENTRY, id: `poll:${id}` })),
    });
    await mount();
    await screen.findAllByText('Vorstandssitzung');
    const today = day(/^Dienstag, 12\. Januar, heute, 4 Einträge$/);
    expect(today.props.accessibilityState).toEqual({ selected: true });
    expect(within(today).getAllByTestId('calendar-dot')).toHaveLength(3);
  });

  it('changes the month by swiping, and asks for that grid alone', async () => {
    serve([at('poll:1', 'Im Februar', '2027-02-10')]);
    await mount();
    expect(await screen.findByText('Im Februar')).toBeTruthy();
    get.mockClear();

    await act(() =>
      fireGestureHandler(getByGestureTestId('calendar-month'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.ACTIVE, translationX: -30 },
        { state: State.END, translationX: -90 },
      ])
    );

    expect(await screen.findByText('Montag, 1. Februar')).toBeTruthy();
    expect(title('Februar 2027')).toBeTruthy();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith({ query: { from: '2027-02-01', to: '2027-03-01' } });
  });

  it('changes the month for a screen reader, and „Heute“ leads back', async () => {
    mockLocale = 'de-AT';
    answer({});
    await mount();
    const step = (name: string, actionName: string) =>
      fireEvent(title(name), 'accessibilityAction', { nativeEvent: { actionName } });

    await step('Jänner 2027', 'increment');
    await step('Februar 2027', 'decrement');
    await step('Jänner 2027', 'decrement');
    expect(title('Dezember 2026')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /^Heute, Dienstag/ }));
    expect(title('Jänner 2027')).toBeTruthy();
    expect(day(/^Dienstag, 12\. Jänner/).props.accessibilityState).toEqual({ selected: true });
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
      query: AHEAD.query,
    });
    expect(project).toHaveBeenCalledWith({
      params: { groupId: 'ortsverband-abcd23' },
      query: GRID.query,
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

  it('takes a calendar off dots and list at once, and keeps the sheet open', async () => {
    answer({
      entries: [
        { ...ENTRY, id: 'card:1', source: 'card', title: 'Antrag' },
        { ...ENTRY, id: 'event:1', source: 'event', title: 'Sitzung', calendarId: 'o1' },
      ],
    });
    await mount();
    expect(await screen.findByText('18:00–20:00 · Termin · Vorstand')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Kalender auswählen' }));

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Aufgaben' }));

    expect(screen.getByRole('checkbox', { name: 'Aufgaben' }).props.accessibilityState).toEqual({
      checked: false,
    });
    expect(screen.queryByText('Antrag', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Sitzung', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Vorstand' })).toBeTruthy();
  });

  it('asks for a project only once it is ticked, and names it', async () => {
    mockProjects = [{ id: 'g1', name: 'Ortsverband' }];
    answer({});
    project.mockResolvedValue({
      status: 200,
      body: { entries: [ENTRY], unavailable: ['card'], connected: null, subscriptions: [] },
    });
    await mount();
    await screen.findByText(EMPTY);
    expect(project).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Kalender auswählen' }));

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ortsverband' }));

    expect(
      await screen.findByText(`18:00–20:00 · ${SCHEDULE_POLL_COPY.name} · Ortsverband`, {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    expect(
      screen.getByText(/^Ortsverband: Aufgaben sind/, { includeHiddenElements: true })
    ).toBeTruthy();
  });

  it('has no choice on a project calendar', async () => {
    project.mockResolvedValue({
      status: 200,
      body: { entries: [], unavailable: [], connected: null, subscriptions: [] },
    });
    await mount('g1');
    await screen.findByText(EMPTY);
    expect(screen.queryByRole('button', { name: 'Kalender auswählen' })).toBeNull();
  });

  it('says that nothing is planned in an empty calendar', async () => {
    answer({});
    await mount();
    expect(await screen.findByText(EMPTY)).toBeTruthy();
  });
});
