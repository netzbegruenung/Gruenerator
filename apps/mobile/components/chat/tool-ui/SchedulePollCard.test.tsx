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
  dates: [
    {
      label: 'So, 10. Januar, 18:00 Uhr',
      slot: { day: '2027-01-10', startTime: '18:00', endTime: '20:00' },
      votes: '2 ja, 1 zur Not',
      isDecided: true,
    },
  ],
  hiddenCount: 2,
};

describe('SchedulePollCard', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockCopy.mockReset().mockResolvedValue(true);
  });

  it('shows the dates as tiles and reads each one as a whole', async () => {
    await render(<SchedulePollCard poll={poll} theme={lightTheme} />);
    expect(screen.getByText('18:00–20:00')).toBeTruthy();
    expect(screen.getByText('und 2 weitere')).toBeTruthy();
    expect(
      screen.getByLabelText('So, 10. Januar, 18:00 Uhr, Termin steht, 2 ja, 1 zur Not')
    ).toBeTruthy();
  });

  it('opens the poll inside the app and copies its link', async () => {
    await render(<SchedulePollCard poll={poll} theme={lightTheme} />);
    await fireEvent.press(screen.getByText('Öffnen'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(focused)/web-page',
      params: { path: '/termine/abc123', title: 'Terminumfrage' },
    });
    await fireEvent.press(screen.getByText('Link kopieren'));
    expect(mockCopy).toHaveBeenCalledWith(link);
    await waitFor(() => expect(screen.getByText('Link kopiert')).toBeTruthy());
  });
});
