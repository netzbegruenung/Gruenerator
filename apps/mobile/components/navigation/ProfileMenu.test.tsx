import { NEWSLETTER_SIGNUP_URL } from '@gruenerator/shared/links';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { BADGE_MAX_FONT_SCALE, ProfileMenu } from './ProfileMenu';

jest.mock('@gruenerator/shared/hooks', () => ({
  useAuth: () => ({
    user: { display_name: 'Kim Muster', email: 'kim@example.org' },
    isLoggingOut: false,
  }),
}));
let mockUnread = 0;
jest.mock('../../hooks/useNotifications', () => ({
  useUnreadCount: () => mockUnread,
}));
jest.mock('../../services/auth', () => ({ logout: jest.fn() }));
jest.mock('../notifications/NotificationList', () => ({ NotificationList: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../common', () => ({ ProfileAvatar: () => null }));

type MeasureCallback = (x: number, y: number, width: number, height: number) => void;

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));

describe('ProfileMenu', () => {
  it('opens the newsletter page in the in-app browser', async () => {
    jest
      .spyOn(
        View.prototype as { measureInWindow: (cb: MeasureCallback) => void },
        'measureInWindow'
      )
      .mockImplementation((cb) => cb(340, 700, 40, 40));
    await render(<ProfileMenu />);
    await fireEvent.press(screen.getByLabelText('Profilmenü öffnen'));
    await fireEvent.press(await screen.findByRole('link', { name: 'Newsletter' }));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(NEWSLETTER_SIGNUP_URL);
  });

  it('keeps the menu entries out of the close button, so VoiceOver can reach them (#6271)', async () => {
    // No layout in jest: the trigger reports where it sits, as it would on a phone.
    jest
      .spyOn(
        View.prototype as { measureInWindow: (cb: MeasureCallback) => void },
        'measureInWindow'
      )
      .mockImplementation((cb) => cb(340, 70, 40, 40));
    await render(<ProfileMenu />);
    await fireEvent.press(screen.getByLabelText('Profilmenü öffnen'));

    const close = await screen.findByRole('button', { name: 'Profilmenü schließen' });
    const settings = screen.getByRole('button', { name: 'Profil und Einstellungen öffnen' });
    expect(
      within(close).queryByRole('button', { name: 'Profil und Einstellungen öffnen' })
    ).toBeNull();
    expect(settings).toBeTruthy();
  });

  it('names the unread count on the trigger, where VoiceOver can hear it (#6271)', async () => {
    mockUnread = 12;
    await render(<ProfileMenu />);
    expect(
      screen.getByRole('button', {
        name: 'Profilmenü öffnen, 12 ungelesene Benachrichtigungen',
      })
    ).toBeTruthy();
    // The pill grows with the text instead of cutting „9+" off at a fixed height.
    expect(screen.getByText('9+').props.maxFontSizeMultiplier).toBe(BADGE_MAX_FONT_SCALE);
    mockUnread = 0;
  });
});
