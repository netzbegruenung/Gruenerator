import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import apiClient from '../../components/utils/apiClient';
import { authStatusQueryOptions } from '../../hooks/useAuth';
import { useAuthStore } from '../../stores/authStore';

import { seedRestoredSession } from './restoredSession';
import { INSTANT_AUTH_CACHE } from './storageKeys';

const getSession = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock('../../lib/authClient', () => ({ authClient: { getSession: () => getSession() } }));

const KEY = authStatusQueryOptions.queryKey;

const storedUser = { id: 'u1' };
const profile = {
  id: 'u1',
  display_name: 'Alex',
  locale: 'de-DE',
  ai_consent_at: '2026-01-01T00:00:00.000Z',
};
const sessionUser = {
  ...profile,
  email: 'a@b.de',
  name: 'Alexandra',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** The cache of the last positive answer, a week old: past the age limit of a web start. */
function writeConfirmed(user: Record<string, unknown>) {
  const timestamp = Date.now() - 7 * 24 * 60 * 60 * 1000;
  localStorage.setItem(
    INSTANT_AUTH_CACHE,
    JSON.stringify({ timestamp, data: { isAuthenticated: true, user } })
  );
}

let client: QueryClient;
let unsubscribe: () => void = () => {};

/** Mounts the query the way AuthBootstrap does, which starts the first request. */
function mountQuery() {
  unsubscribe = new QueryObserver(client, authStatusQueryOptions).subscribe(() => {});
}

beforeEach(() => {
  localStorage.clear();
  writeConfirmed(profile);
  client = new QueryClient();
  getSession.mockReset();
  getSession.mockReturnValue(new Promise(() => {}));
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: {} });
  useAuthStore.setState({ user: null, isAuthenticated: false, hasServerConfirmed: false });
});

afterEach(() => {
  unsubscribe();
  client.clear();
  vi.restoreAllMocks();
});

describe('seedRestoredSession', () => {
  it('signs the guards and the store in while the server is still being asked', () => {
    mountQuery();
    seedRestoredSession(client, storedUser);

    expect(client.getQueryData(KEY)).toMatchObject({ isAuthenticated: true, user: { id: 'u1' } });
    expect(useAuthStore.getState()).toMatchObject({
      isAuthenticated: true,
      hasServerConfirmed: false,
      user: { display_name: 'Alex' },
    });
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it('lets the server answer replace the seed', async () => {
    let answer: (value: unknown) => void = () => {};
    getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mountQuery();
    seedRestoredSession(client, storedUser);

    answer({ data: { user: sessionUser }, error: null });
    await vi.waitFor(() => expect(useAuthStore.getState().hasServerConfirmed).toBe(true));
    expect(useAuthStore.getState().user?.display_name).toBe('Alexandra');
  });

  it('signs out again when the server says guest', async () => {
    let answer: (value: unknown) => void = () => {};
    getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mountQuery();
    seedRestoredSession(client, storedUser);

    answer({ data: null, error: null });
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual({ isAuthenticated: false }));
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('does not overwrite a guest answer that is already there', () => {
    client.setQueryData(KEY, { isAuthenticated: false });
    seedRestoredSession(client, storedUser);

    expect(client.getQueryData(KEY)).toEqual({ isAuthenticated: false });
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('does not sign in again once the server has ended the session', () => {
    // Guest answers, dead sessions and logout all remove the cache; the token stays on disk.
    localStorage.removeItem(INSTANT_AUTH_CACHE);
    seedRestoredSession(client, storedUser);

    expect(client.getQueryData(KEY)).toBeUndefined();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('ignores the profile of another account', () => {
    seedRestoredSession(client, { id: 'u2' });
    expect(client.getQueryData(KEY)).toBeUndefined();
  });

  it.each(['ai_consent_at', 'locale'])('waits for the server when %s is unknown', (field) => {
    writeConfirmed({ ...profile, [field]: null });
    seedRestoredSession(client, storedUser);

    expect(client.getQueryData(KEY)).toBeUndefined();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
