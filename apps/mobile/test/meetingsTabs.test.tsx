import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { type Text as TextType } from 'react-native';

import MeetingsScreen from '../app/(focused)/meetings';

let mockAllowed = new Set<string>();
const mockCalendar = jest.fn();

jest.mock('expo-router', () => ({
  Stack: { Toolbar: Object.assign(() => null, { Button: () => null }) },
  useLocalSearchParams: () => ({ tab: 'Kalender' }),
  useRouter: () => ({ push: () => {} }),
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
jest.mock('../hooks/useEarlyAccess', () => ({
  useAllowedFeatures: () => ({ allowed: mockAllowed, isLoading: false }),
}));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({}) }));
jest.mock('../components/meetings/OverviewList', () => ({ overviewStyles: {} }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/common/Fab', () => ({ Fab: () => null }));
jest.mock('../components/common/SegmentedControl', () => {
  const { Text } = jest.requireActual<{ Text: typeof TextType }>('react-native');
  return {
    SegmentedControl: ({ options, value }: { options: { label: string }[]; value: string }) => (
      <Text>{`${options.map((o) => o.label).join(' ')} | ${value}`}</Text>
    ),
  };
});
jest.mock('../components/meetings/CalendarList', () => ({
  CalendarList: ({ header }: { header: ReactNode }) => {
    mockCalendar();
    return header;
  },
}));
jest.mock('../components/meetings/MeetingList', () => ({
  MeetingList: ({ header }: { header: ReactNode }) => header,
}));
jest.mock('../components/meetings/PollList', () => ({
  PollList: ({ header }: { header: ReactNode }) => header,
}));
jest.mock('../components/meetings/UploadSheet', () => ({ UploadSheet: () => null }));
jest.mock('../components/navigation/SubpageScreen', () => ({
  SubpageScreen: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('../services/documentPicker', () => ({}));
jest.mock('../stores/meetingUploadStore', () => ({}));

describe('the tabs of „Termine“', () => {
  it('shows a tab for each thing the person may use', async () => {
    mockAllowed = new Set(['kalender', 'meetings', 'terminumfragen']);
    await render(<MeetingsScreen />);
    expect(screen.getByText('Kalender Aufnahmen Terminumfragen | Kalender')).toBeTruthy();
    expect(mockCalendar).toHaveBeenCalled();
  });

  it('neither shows nor asks for it otherwise, also by a link', async () => {
    mockAllowed = new Set(['meetings', 'terminumfragen']);
    mockCalendar.mockClear();
    await render(<MeetingsScreen />);
    expect(screen.getByText('Aufnahmen Terminumfragen | Aufnahmen')).toBeTruthy();
    expect(mockCalendar).not.toHaveBeenCalled();
  });

  it('says so when nothing of it is unlocked', async () => {
    mockAllowed = new Set(['sites']);
    await render(<MeetingsScreen />);
    expect(screen.getByText(/nicht freigeschaltet/)).toBeTruthy();
  });
});
