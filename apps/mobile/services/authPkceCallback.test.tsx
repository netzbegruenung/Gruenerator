import { describe, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';

import AuthCallback from '../app/auth/callback';

const mockRemove = jest.fn(async () => {});

jest.mock('expo-router', () => ({
  Redirect: () => null,
  useLocalSearchParams: () => ({ error: 'no_session' }),
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined, isError: false }),
}));
jest.mock('@gruenerator/shared/stores', () => ({ useAuthStore: () => null }));
jest.mock('./api', () => ({ initializeApiClient: jest.fn() }));
jest.mock('./auth', () => ({ configureAuthStore: jest.fn(), handleAuthCallback: jest.fn() }));
jest.mock('./storage', () => ({ secureStorage: { removeLoginVerifier: () => mockRemove() } }));

describe('auth callback route', () => {
  it('drops the login verifier when the server reports an error', async () => {
    await render(<AuthCallback />);

    await waitFor(() => expect(mockRemove).toHaveBeenCalled());
  });
});
