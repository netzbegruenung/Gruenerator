/* eslint-disable import-x/order -- `@jest/globals` MUST stay the first import:
   babel-plugin-jest-hoist lifts the `jest.mock` calls above the other requires. */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { useAuthStore } from '@gruenerator/shared/stores';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { PushSettingsSection } from './PushSettingsSection';

const mockIsPushEnabled = jest.fn<() => Promise<boolean>>();
const mockSendTestPush = jest.fn<() => Promise<string | null>>();
jest.mock('../../services/push/pushRegistration', () => ({
  isPushEnabled: () => mockIsPushEnabled(),
  sendTestPush: () => mockSendTestPush(),
}));
jest.mock('../../services/share', () => ({ openUrl: jest.fn() }));
jest.mock('../../services/devAuth', () => ({ DEV_AUTH_BYPASS: false }));
jest.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({
    notifications: {
      getPreferences: () => Promise.resolve({ status: 200, body: { preferences: {} } }),
    },
  }),
}));

const signIn = (is_admin: boolean) =>
  useAuthStore.setState({ user: { id: 'u1', is_admin } as never });

describe('PushSettingsSection: Test-Push', () => {
  beforeEach(() => {
    mockIsPushEnabled.mockResolvedValue(true);
    mockSendTestPush.mockResolvedValue(null);
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('is hidden from everyone who is not an instance admin', async () => {
    signIn(false);
    await render(<PushSettingsSection />);
    expect(await screen.findByText('Push-Mitteilungen für')).toBeTruthy();
    expect(screen.queryByText('Test-Push senden')).toBeNull();
  });

  it('is hidden while push is off on this device', async () => {
    signIn(true);
    mockIsPushEnabled.mockResolvedValue(false);
    await render(<PushSettingsSection />);
    await waitFor(() => expect(mockIsPushEnabled).toHaveBeenCalled());
    expect(screen.queryByText('Test-Push senden')).toBeNull();
  });

  it('shows an admin why Apple or Google refused', async () => {
    signIn(true);
    mockSendTestPush.mockResolvedValue('403 InvalidProviderToken');
    await render(<PushSettingsSection />);
    await fireEvent.press(await screen.findByText('Test-Push senden'));
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Test-Push nicht gesendet',
        '403 InvalidProviderToken'
      )
    );
  });
});
