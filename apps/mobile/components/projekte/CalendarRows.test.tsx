/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type CalendarEntry } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import { CalendarRows } from './CalendarRows';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: () => {},
}));
jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: 'de-DE' }) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// The skeleton and the icons of the card ask for the UI runtime, which jest does not have.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));

const at = (id: string, title: string, start: string, end: string): CalendarEntry => ({
  id,
  source: 'event',
  title,
  allDay: false,
  start,
  end,
  path: null,
  calendarId: null,
  editable: false,
});

const project = jest.fn<(request: unknown) => Promise<unknown>>();

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2027-01-12T12:00:00.000Z') });
  (getContractsClient as jest.Mock).mockReturnValue({ calendar: { project } });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('CalendarRows', () => {
  it('shows only what is still to come, from one request', async () => {
    project.mockResolvedValue({
      status: 200,
      body: {
        entries: [
          at('1', 'Frühstück', '2027-01-12T07:00:00.000Z', '2027-01-12T08:00:00.000Z'),
          at('2', 'Sitzung', '2027-01-12T17:00:00.000Z', '2027-01-12T19:00:00.000Z'),
        ],
        unavailable: [],
        connected: null,
        subscriptions: [],
      },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    await render(
      <QueryClientProvider client={client}>
        <CalendarRows groupId="g1" onOpen={jest.fn()} />
      </QueryClientProvider>
    );

    expect(await screen.findByText('Sitzung')).toBeTruthy();
    expect(screen.queryByText('Frühstück')).toBeNull();
    expect(project.mock.calls).toEqual([
      [{ params: { groupId: 'g1' }, query: { from: '2027-01-12', to: '2027-02-23' } }],
    ]);
  });
});
