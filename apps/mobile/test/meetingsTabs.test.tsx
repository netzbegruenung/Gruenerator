import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { type Text as TextType } from 'react-native';

import MeetingsScreen from '../app/(focused)/meetings';
import { CalendarSection } from '../components/meetings/CalendarSection';
import { OverviewList } from '../components/meetings/OverviewList';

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
}));
jest.mock('../components/meetings/CalendarList', () => ({ CalendarList: mockText('Monat') }));
jest.mock('../components/meetings/MeetingList', () => ({ MeetingList: mockText('Liste') }));
jest.mock('../components/meetings/PollList', () => ({ PollList: mockText('Umfragen') }));
jest.mock('../components/meetings/UploadSheet', () => ({ UploadSheet: () => null }));
jest.mock('../components/navigation/SubpageScreen', () => ({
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
jest.mock('../stores/meetingUploadStore', () => ({}));

beforeEach(() => {
  mockPush.mockClear();
  mockTab = 'Kalender';
});

describe('an area of „Termine“ opened by a link', () => {
  it('opens the one the link names', async () => {
    mockAllowed = new Set(['kalender', 'meetings', 'terminumfragen']);
    await render(<MeetingsScreen />);
    expect(screen.getByText('Mein Kalender')).toBeTruthy();
    expect(screen.getByText('Monat')).toBeTruthy();
    await screen.unmount();
    mockTab = 'Grudels';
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

describe('the sections of the Termine tab', () => {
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
    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as unknown);
    expect(names).toHaveLength(3);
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

  it('shows the first entries and the rest on demand', async () => {
    const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
    const list = {
      section: 'Aufnahmen',
      items: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      isPending: false,
      refetch: () => Promise.resolve(),
      row: ({ id }: { id: string }) => <Text>{`Eintrag ${id}`}</Text>,
      loadingLabel: '',
      errorText: '',
      emptyText: '',
    };
    await render(<OverviewList {...list} />);
    expect(screen.getAllByText(/^Eintrag/)).toHaveLength(3);
    await fireEvent.press(screen.getByRole('button', { name: 'Alle 4 anzeigen' }));
    expect(screen.getAllByText(/^Eintrag/)).toHaveLength(4);
    await screen.unmount();
    await render(<OverviewList {...list} showAll />);
    expect(screen.getAllByText(/^Eintrag/)).toHaveLength(4);
  });
});
