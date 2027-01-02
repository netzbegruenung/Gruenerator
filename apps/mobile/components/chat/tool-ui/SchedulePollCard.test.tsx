import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { lightTheme } from '../../../theme/colors';

import { SchedulePollCard } from './SchedulePollCard';

const mockPush = jest.fn();
const mockCopy = jest.fn<(text: string) => Promise<boolean>>();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@gruenerator/shared/hooks', () => ({ useAuth: () => ({ locale: 'de-DE' }) }));
jest.mock('../../../services/share', () => ({
  copyToClipboard: (text: string) => mockCopy(text),
}));

const link = 'https://gruenerator.eu/termine/abc123';
const poll = {
  title: 'Vorstand',
  link,
  answers: '3 Antworten',
  allDays: ['2031-01-12', '2031-01-12', '2031-01-28'],
  days: [
    {
      day: '2031-01-12',
      dates: [
        {
          label: 'So, 12. Januar, 18:00 Uhr',
          slot: { day: '2031-01-12', startTime: '18:00', endTime: '20:00' },
          votes: '2 ja, 1 zur Not',
          isDecided: true,
        },
        {
          label: 'So, 12. Januar, 20:00 Uhr',
          slot: { day: '2031-01-12', startTime: '20:00', endTime: null },
          votes: '',
          isDecided: false,
        },
      ],
    },
  ],
  hidden: 'und 1 weiterer Tag',
};

describe('SchedulePollCard', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockCopy.mockReset().mockResolvedValue(true);
  });

  it('shows a day with its times as one tile and reads it as a whole', async () => {
    await render(<SchedulePollCard poll={poll} theme={lightTheme} />);
    expect(screen.getByText('18:00–20:00')).toBeTruthy();
    expect(screen.getByText('ab 20:00')).toBeTruthy();
    expect(screen.getByText('3 Termine, 12.–28. Januar 2031')).toBeTruthy();
    expect(screen.getByText('und 1 weiterer Tag')).toBeTruthy();
    expect(
      screen.getByLabelText(
        'So, 12. Januar, 18:00 Uhr, Termin steht, 2 ja, 1 zur Not, So, 12. Januar, 20:00 Uhr'
      )
    ).toBeTruthy();
  });

  it('opens the poll inside the app and copies its link', async () => {
    await render(<SchedulePollCard poll={poll} theme={lightTheme} />);
    await fireEvent.press(screen.getByText('Öffnen'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(focused)/web-page',
      params: { path: '/termine/abc123', title: SCHEDULE_POLL_COPY.name },
    });
    await fireEvent.press(screen.getByText('Link kopieren'));
    expect(mockCopy).toHaveBeenCalledWith(link);
    await waitFor(() => expect(screen.getByText('Link kopiert')).toBeTruthy());
  });
});
