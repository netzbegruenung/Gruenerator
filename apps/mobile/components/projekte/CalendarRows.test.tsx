/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { actionUrlToRoute } from '../../utils/actionUrl';

import { CalendarRows } from './CalendarRows';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: () => {},
}));
jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: 'de-DE' }) }));

const entry = (day: number, over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  id: `poll:${day}`,
  source: 'poll',
  title: `Sitzung ${day}`,
  allDay: false,
  start: `2099-01-${day}T17:00:00.000Z`,
  end: `2099-01-${day}T19:00:00.000Z`,
  path: `/termine/t${day}`,
  calendarId: null,
  editable: false,
  ...over,
});

const project = jest.fn<(request: unknown) => Promise<unknown>>();
const onOpen = jest.fn();

async function mount(view: Partial<CalendarView>, status = 200) {
  project.mockResolvedValue({
    status,
    body: { entries: [], unavailable: [], connected: null, ...view },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <CalendarRows groupId="g1" onOpen={onOpen} />
    </QueryClientProvider>
  );
}

const EMPTY = 'Keine Termine in den nächsten sechs Wochen.';

beforeEach(() => {
  jest.clearAllMocks();
  (getContractsClient as jest.Mock).mockReturnValue({ calendar: { project } });
});

describe('CalendarRows', () => {
  it('shows the next three; an entry opens itself, the title the area', async () => {
    await mount({ entries: [entry(12), entry(13), entry(14), entry(15)] });
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Sitzung 12, .*18:00–20:00/ })
    );
    expect(mockPush).toHaveBeenCalledWith(actionUrlToRoute('/termine/t12'));
    expect(screen.getByText('Sitzung 14')).toBeTruthy();
    expect(screen.queryByText('Sitzung 15')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Kalender' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('says that there is nothing coming', async () => {
    await mount({});
    expect(await screen.findByText(EMPTY)).toBeTruthy();
  });

  it('names a source it cannot read instead of saying there is nothing', async () => {
    await mount({ unavailable: ['card'] });
    expect(await screen.findByText(/Aufgaben sind gerade nicht vollständig lesbar/)).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it('goes nowhere for an entry that has no page', async () => {
    await mount({ entries: [entry(12, { path: null })] });
    expect(await screen.findByLabelText(/^Sitzung 12, /)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Sitzung 12/ })).toBeNull();
  });

  it('says that there is no such project', async () => {
    await mount({}, 404);
    expect(await screen.findByText('Projekt nicht gefunden.')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it('says that it could not be loaded', async () => {
    await mount({}, 500);
    expect(await screen.findByText('Der Kalender konnte nicht geladen werden.')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });
});
