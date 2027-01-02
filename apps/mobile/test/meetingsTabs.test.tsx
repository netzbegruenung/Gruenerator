import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { type Text as TextType } from 'react-native';

import MeetingsScreen from '../app/(focused)/meetings';
import { CalendarSection } from '../components/meetings/CalendarChoices';
import { RecentList } from '../components/meetings/RecentList';

let mockAllowed = new Set<string>();
let mockTab = 'Kalender';
const mockPush = jest.fn();
const mockUpcoming = jest.fn((_groupId: string | null) => ({}));

// A function declaration: the mocks run before any constant is set.
function mockText(text: string) {
  return () => {
    const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
    return <Text>{text}</Text>;
  };
}
function mockRow({
  isMixed,
  ...item
}: {
  isMixed: boolean;
  meeting?: { title: string };
  poll?: { title: string };
}) {
  const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
  return (
    <>
      <Text>{isMixed ? (item.meeting ? 'recording' : 'poll') : ''}</Text>
      <Text>{(item.meeting ?? item.poll)?.title}</Text>
    </>
  );
}
jest.mock('expo-router', () => ({
  Stack: { Toolbar: Object.assign(() => null, { Button: () => null }) },
  useLocalSearchParams: () => ({ tab: mockTab }),
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: () => {},
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
jest.mock('@gruenerator/shared/groups', () => ({
  useUserGroups: () => ({
    data: [
      { id: 'g2', name: 'Ortsverband' },
      { id: 'g1', name: 'Klimaschutz' },
      { id: 'g3', name: 'Grünerator', is_system: true },
      { id: 'g4', name: 'Alt', archived_at: '2026-01-01' },
    ],
    isError: false,
  }),
}));
jest.mock('../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: mockAllowed, isLoading: false }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/common/Fab', () => ({ Fab: () => null }));
jest.mock('../components/common/Skeleton', () => ({ SkeletonRows: () => null }));
jest.mock('../components/meetings/useCalendar', () => ({
  useUpcomingEntries: (groupId: string | null) => mockUpcoming(groupId),
  useRecentEntries: () => ({
    entries: [
      {
        id: 'card:1',
        source: 'card',
        title: 'Mitte',
        allDay: true,
        start: '2027-01-10',
        end: '2027-01-11',
        path: null,
        calendarName: null,
      },
    ],
    refetch: () => Promise.resolve(),
  }),
}));
jest.mock('../components/meetings/CalendarList', () => ({ CalendarList: mockText('Monat') }));
jest.mock('../components/meetings/MeetingList', () => ({
  MeetingList: mockText('Liste'),
  MeetingUploads: () => null,
  MeetingRow: mockRow,
  useMeetings: () => ({
    items: [{ id: 'm', title: 'Alt', startedAt: '2027-01-09T10:00:00.000Z' }],
    search: '',
    refetch: () => Promise.resolve(),
  }),
}));
jest.mock('../components/meetings/PollList', () => ({
  PollList: mockText('Umfragen'),
  PollRow: mockRow,
  usePolls: () => ({
    items: [{ id: 'p', title: 'Neu', createdAt: '2027-01-11T10:00:00.000Z' }],
    refetch: () => Promise.resolve(),
  }),
}));
jest.mock('../components/meetings/UploadSheet', () => ({ UploadSheet: () => null }));
jest.mock('../components/navigation/SubpageScreen', () => ({
  UnderHeader: ({ children }: { children: ReactNode }) => children,
  StaticUnderHeader: ({ children }: { children: ReactNode }) => children,
  SubpageScreen: ({ title, children }: { title: string; children: ReactNode }) => {
    const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
    return (
      <>
        <Text>{title}</Text>
        {children}
      </>
    );
  },
}));
jest.mock('../services/documentPicker', () => ({}));
jest.mock('../stores/meetingUploadStore', () => ({
  useMeetingUploads: (select: (state: { uploads: unknown[] }) => unknown) =>
    select({ uploads: [] }),
}));

beforeEach(() => {
  mockPush.mockClear();
  mockTab = 'Kalender';
});

function buttonLabels() {
  return screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as unknown);
}

describe('an area of „Termine“ opened by a link', () => {
  it('opens the one the link names', async () => {
    mockAllowed = new Set(['kalender', 'meetings', 'terminumfragen']);
    await render(<MeetingsScreen />);
    expect(screen.getByText('Mein Kalender')).toBeTruthy();
    expect(screen.getByText('Monat')).toBeTruthy();
    await screen.unmount();
    mockTab = SCHEDULE_POLL_COPY.plural;
    await render(<MeetingsScreen />);
    expect(screen.getByText('Umfragen')).toBeTruthy();
  });

  it('falls back to what the person may use', async () => {
    mockAllowed = new Set(['meetings', 'terminumfragen']);
    await render(<MeetingsScreen />);
    expect(screen.getByText('Liste')).toBeTruthy();
    expect(screen.queryByText('Monat')).toBeNull();
  });

  it('says so when nothing of it is unlocked', async () => {
    mockAllowed = new Set(['sites']);
    await render(<MeetingsScreen />);
    expect(screen.getByText(/nicht freigeschaltet/)).toBeTruthy();
  });
});

describe('the areas of the Termine tab', () => {
  const view = { entries: [], today: '2027-01-12', notices: [], isPending: false };
  const sitzung = {
    id: '1',
    source: 'event',
    title: 'Sitzung',
    allDay: false,
    start: '2027-01-12T17:00:00.000Z',
    end: '2027-01-12T19:00:00.000Z',
  };

  it('lists the own calendar first, then the projects, with what comes next', async () => {
    mockUpcoming.mockImplementation((groupId) =>
      groupId === null
        ? { ...view, dateLocale: 'de-DE', entries: [sitzung] }
        : groupId === 'g1'
          ? { ...view, dateLocale: 'de-DE', notices: ['Nicht lesbar.'] }
          : { ...view, dateLocale: 'de-DE' }
    );
    await render(<CalendarSection />);
    expect(buttonLabels()).toHaveLength(4);
    expect(screen.getByText('Heute · 18:00 · Sitzung')).toBeTruthy();
    expect(screen.getByText('Nicht lesbar.')).toBeTruthy();
    expect(screen.getAllByText(/Keine Termine/)).toHaveLength(1);
    await fireEvent.press(screen.getByText('Mein Kalender'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(focused)/meetings',
      params: { tab: 'Kalender' },
    });
    await fireEvent.press(screen.getByText('Klimaschutz'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(focused)/projekte/[id]/[bereich]',
      params: { id: 'g1', bereich: 'kalender' },
    });
  });

  it('opens the page with all calendars from the heading', async () => {
    mockUpcoming.mockImplementation(() => ({ ...view, dateLocale: 'de-DE' }));
    await render(<CalendarSection />);
    await fireEvent.press(screen.getByLabelText('Kalender, Testphase, alle anzeigen'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(focused)/meetings',
      params: { tab: 'Alle Kalender' },
    });
    await screen.unmount();
    mockAllowed = new Set(['kalender']);
    mockTab = 'Alle Kalender';
    await render(<MeetingsScreen />);
    expect(screen.getByText('Ortsverband')).toBeTruthy();
    expect(screen.queryByLabelText('Kalender, Testphase, alle anzeigen')).toBeNull();
  });

  it('mixes everything under „Zuletzt“, the newest first, and says what it is', async () => {
    mockAllowed = new Set(['kalender', 'meetings', 'terminumfragen']);
    await render(<RecentList term="" />);
    const names = screen.getAllByText(/^(Alt|Neu|Mitte)$/).map((t) => t.props.children as unknown);
    expect(names).toEqual(['Neu', 'Mitte', 'Alt']);
    for (const kind of ['recording', 'poll', 'Aufgabe']) {
      expect(screen.getByText(kind)).toBeTruthy();
    }
    expect(screen.queryByText(/Januar|Ganztägig/)).toBeNull();
  });
});
