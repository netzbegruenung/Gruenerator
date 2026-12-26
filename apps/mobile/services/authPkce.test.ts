import * as mockNodeCrypto from 'node:crypto';

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type * as authModule from './auth';

const mockStore = new Map<string, string>();
const mockPost = jest.fn<(url: string, body: unknown) => Promise<unknown>>();
const mockOpen = jest.fn<(url: string) => Promise<{ type: string; url?: string }>>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockStore.set(key, value),
  deleteItemAsync: async (key: string) => void mockStore.delete(key),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  getRandomBytesAsync: async (count: number) => new Uint8Array(mockNodeCrypto.randomBytes(count)),
  digestStringAsync: async (_algorithm: string, data: string) =>
    mockNodeCrypto.createHash('sha256').update(data).digest('base64'),
}));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'gruenerator://auth/callback' }));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (url: string) => mockOpen(url),
}));
jest.mock('@gruenerator/chat/stores', () => ({ useUserProfileStore: {} }));
jest.mock('@gruenerator/shared/api', () => ({ getContractsClient: jest.fn() }));
jest.mock('@gruenerator/shared/stores', () => ({
  useAuthStore: { getState: () => ({ user: null, setAuthState: jest.fn() }) },
  setAuthStoreConfig: jest.fn(),
}));
jest.mock('./queryClient', () => ({ queryClient: { clear: jest.fn() } }));
jest.mock('./monitorCache', () => ({ clearPersistedMonitorQueries: jest.fn() }));
jest.mock('./api', () => ({
  getGlobalApiClient: () => ({
    post: mockPost,
    get: async () => ({ data: {} }),
  }),
  API_ENDPOINTS: {
    AUTH_LOGIN: '/auth/login',
    AUTH_TOKEN_EXCHANGE_CODE: '/exchange',
    AUTH_PROFILE: '/profile',
  },
}));

type Auth = typeof authModule;

/** A new module registry stands for a new app process; SecureStore survives it. */
function startProcess(): Auth {
  let auth: Auth | null = null;
  jest.isolateModules(() => {
    auth = jest.requireActual<Auth>('./auth');
  });
  return auth as unknown as Auth;
}

const VERIFIER_KEY = 'auth_login_verifier';
const CALLBACK = 'gruenerator://auth/callback';

const session = { data: { token: 'tok', user: { id: 'u1' } } };

const sha256 = (value: string) =>
  mockNodeCrypto.createHash('sha256').update(value).digest('base64url');

const challengeOf = (authUrl: string) => new URL(authUrl).searchParams.get('code_challenge');

const exchangeBody = () =>
  mockPost.mock.calls[0]?.[1] as { code: string; codeVerifier?: string } | undefined;

/** Opens the browser and never hears back, as when the OS kills the app. */
async function startAbandonedLogin(auth: Auth): Promise<string> {
  const opened = new Promise<string>((resolve) => {
    mockOpen.mockImplementationOnce((url) => {
      resolve(url);
      return new Promise(() => {});
    });
  });
  void auth.login('gruenerator-login');
  return opened;
}

beforeEach(() => {
  mockStore.clear();
  mockPost.mockReset().mockResolvedValue(session);
  mockOpen.mockReset();
});

describe('login with PKCE', () => {
  it('sends the S256 challenge of the verifier it later exchanges', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: `${CALLBACK}?code=c1` });

    expect(await startProcess().login('gruenerator-login')).toEqual({ success: true });

    const challenge = challengeOf(mockOpen.mock.calls[0]![0]);
    const body = exchangeBody();
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body?.codeVerifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
    expect(sha256(body!.codeVerifier!)).toBe(challenge);
  });

  it('reads the stored verifier when the callback starts a new process', async () => {
    const authUrl = await startAbandonedLogin(startProcess());

    expect(await startProcess().handleAuthCallback('c1')).toEqual({ success: true });

    expect(sha256(exchangeBody()!.codeVerifier!)).toBe(challengeOf(authUrl));
    expect(mockStore.has(VERIFIER_KEY)).toBe(false);
  });

  it('exchanges once when the callback is delivered twice', async () => {
    const auth = startProcess();
    let fromRouter: Promise<unknown> = Promise.resolve();
    mockOpen.mockImplementation(async () => {
      fromRouter = auth.handleAuthCallback('c1');
      return { type: 'success', url: `${CALLBACK}?code=c1` };
    });

    const fromBrowser = await auth.login('gruenerator-login');

    expect(fromBrowser).toEqual({ success: true });
    expect(await fromRouter).toEqual({ success: true });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(exchangeBody()?.codeVerifier).toBeDefined();
  });

  it('replaces the verifier of an earlier login', async () => {
    await startAbandonedLogin(startProcess());
    const first = mockStore.get(VERIFIER_KEY);
    await startAbandonedLogin(startProcess());

    expect(mockStore.get(VERIFIER_KEY)).not.toBe(first);
  });

  it.each([
    ['success', () => mockPost.mockResolvedValue(session)],
    ['a rejected exchange', () => mockPost.mockRejectedValue(new Error('nope'))],
    ['an incomplete answer', () => mockPost.mockResolvedValue({ data: {} })],
  ])('drops the verifier after %s', async (_name, arrange) => {
    arrange();
    mockOpen.mockResolvedValue({ type: 'success', url: `${CALLBACK}?code=c1` });

    await startProcess().login('gruenerator-login');

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockStore.has(VERIFIER_KEY)).toBe(false);
  });

  it.each([
    ['cancel', { type: 'cancel' }],
    ['an error callback', { type: 'success', url: `${CALLBACK}?error=no_session` }],
  ])('drops the verifier on %s', async (_name, result) => {
    mockOpen.mockResolvedValue(result);

    await startProcess().login('gruenerator-login');

    expect(mockStore.has(VERIFIER_KEY)).toBe(false);
  });

  it('drops the verifier when the browser cannot open', async () => {
    mockOpen.mockRejectedValue(new Error('no browser'));

    await startProcess().login('gruenerator-login');

    expect(mockStore.has(VERIFIER_KEY)).toBe(false);
  });

  // Android reports `dismiss` when the app comes back to the foreground, which
  // can happen while the router is still delivering the callback.
  it('keeps the verifier on dismiss for a callback that is still on its way', async () => {
    mockOpen.mockResolvedValue({ type: 'dismiss' });
    const auth = startProcess();

    await auth.login('gruenerator-login');

    expect(await auth.handleAuthCallback('c1')).toEqual({ success: true });
    expect(exchangeBody()?.codeVerifier).toBeDefined();
  });

  it('exchanges without a verifier when none was stored', async () => {
    await startProcess().handleAuthCallback('c1');

    expect(exchangeBody()).toEqual({ code: 'c1' });
  });
});
