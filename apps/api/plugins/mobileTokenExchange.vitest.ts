import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import express from 'express';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const envMock = vi.hoisted(() => ({
  NODE_ENV: 'test' as string,
  SESSION_SECRET: 'test-session-secret' as string | null,
  DISABLE_RATE_LIMITS: true,
}));

const redisStrings = vi.hoisted(() => new Map<string, string>());
const redisClient = vi.hoisted(() => ({
  setEx: vi.fn(async (key: string, _ttl: number, value: string) => {
    redisStrings.set(key, value);
  }),
  getDel: vi.fn(async (key: string) => {
    const value = redisStrings.get(key) ?? null;
    redisStrings.delete(key);
    return value;
  }),
}));

const getSession = vi.hoisted(() => vi.fn());
const signInSocial = vi.hoisted(() => vi.fn());

vi.mock('../config/env.js', () => ({ env: envMock }));
vi.mock('../config/betterAuth.js', () => ({ auth: { api: { getSession, signInSocial } } }));
vi.mock('../utils/redis/client.js', () => ({ default: redisClient }));
vi.mock('../utils/logger.js', () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));
vi.mock('../utils/observability/captureAuthIssue.js', () => ({ captureAuthIssue: vi.fn() }));

const { mobileTokenExchange } = await import('./mobileTokenExchange.js');
const { default: appLoginRouter } = await import('../routes/auth/appLogin.js');

const USER = { id: 'user-1', email: 'user@example.org' };
const internalAdapter = {
  findUserById: vi.fn(async (id: string) => (id === USER.id ? USER : null)),
  createSession: vi.fn(async () => ({
    token: 'session-token',
    expiresAt: new Date('2026-11-21T00:00:00Z'),
  })),
};

type Invoke = (input: unknown) => Promise<unknown>;

async function exchange(code: string, codeVerifier?: unknown): Promise<{ token?: string } | Error> {
  const { tokenExchangeCode } = mobileTokenExchange().endpoints;
  try {
    return (await (tokenExchangeCode as unknown as Invoke)({
      body: { code, ...(codeVerifier !== undefined && { codeVerifier }) },
      context: { internalAdapter },
    })) as { token?: string };
  } catch (err) {
    return err as Error;
  }
}

/** Signs a code exactly like `appLogin.ts`, without storing its jti. */
function signCode(secret: string, jti: string): Promise<string> {
  return new SignJWT({ token_use: 'app_login_code', sub: USER.id, jti })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('60s')
    .setIssuer('gruenerator-auth')
    .setAudience('gruenerator-app-login-code')
    .sign(new TextEncoder().encode(secret));
}

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(appLoginRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  redisStrings.clear();
  vi.clearAllMocks();
});

/** Runs the real `/app-callback` and returns the code it hands to the app. */
async function mintViaAppCallback(): Promise<string> {
  redisStrings.set(
    'app-login:state:nonce-1',
    JSON.stringify({ redirectTo: 'gruenerator://auth/callback' })
  );
  return finishLogin('nonce-1');
}

async function finishLogin(nonce: string): Promise<string> {
  getSession.mockResolvedValueOnce({ user: { id: USER.id } });
  const res = await fetch(`${baseUrl}/app-callback?state=${nonce}`, { redirect: 'manual' });
  expect(res.status).toBe(302);
  const code = new URL(res.headers.get('location') ?? '').searchParams.get('code');
  expect(code).toBeTruthy();
  return code ?? '';
}

describe('native session exchange', () => {
  it('offers the one-time login code as the only way in', () => {
    const paths = Object.values(mobileTokenExchange().endpoints).map((endpoint) => endpoint.path);

    expect(paths).toEqual(['/token-exchange-code']);
  });
});

describe('app login code', () => {
  it('exchanges a freshly minted code for a session', async () => {
    const result = await exchange(await mintViaAppCallback());

    expect(result).toMatchObject({ token: 'session-token' });
    expect(internalAdapter.createSession).toHaveBeenCalledWith(USER.id, false);
  });

  it('refuses the second redemption of the same code', async () => {
    const code = await mintViaAppCallback();

    await exchange(code);
    const second = await exchange(code);

    expect(second).toBeInstanceOf(Error);
    expect(internalAdapter.createSession).toHaveBeenCalledTimes(1);
  });

  it('refuses a validly signed code whose jti was never stored', async () => {
    const result = await exchange(await signCode('test-session-secret', 'never-stored'));

    expect(result).toBeInstanceOf(Error);
    expect(internalAdapter.createSession).not.toHaveBeenCalled();
  });

  it('refuses a code whose stored subject differs from the signed one', async () => {
    redisStrings.set('app-login:code:jti-1', 'someone-else');

    const result = await exchange(await signCode('test-session-secret', 'jti-1'));

    expect(result).toBeInstanceOf(Error);
    expect(internalAdapter.createSession).not.toHaveBeenCalled();
  });
});

describe('app login code with PKCE', () => {
  const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

  const login = (query: string) =>
    fetch(
      `${baseUrl}/login?source=gruenes-netz-login&redirectTo=${encodeURIComponent('gruenerator://auth/callback')}${query}`,
      { redirect: 'manual' }
    );

  /** `/login` up to the code, with the challenge the app sent. */
  async function mintWithChallenge(): Promise<string> {
    signInSocial.mockResolvedValueOnce(Response.json({ url: 'https://keycloak.invalid/auth' }));
    expect((await login(`&code_challenge=${CHALLENGE}`)).status).toBe(302);
    const [key] = [...redisStrings.keys()];
    return finishLogin(key.replace('app-login:state:', ''));
  }

  it('exchanges the code for the matching verifier only', async () => {
    const code = await mintWithChallenge();

    for (const wrong of [undefined, '', `${VERIFIER}x`, CHALLENGE, 1, null]) {
      expect(await exchange(code, wrong)).toBeInstanceOf(Error);
    }
    expect(internalAdapter.createSession).not.toHaveBeenCalled();
    expect(await exchange(code, VERIFIER)).toMatchObject({ token: 'session-token' });
    expect(await exchange(code, VERIFIER)).toBeInstanceOf(Error);
  });

  it('refuses a verifier for a code from a login without a challenge', async () => {
    expect(await exchange(await mintViaAppCallback(), VERIFIER)).toBeInstanceOf(Error);
    expect(internalAdapter.createSession).not.toHaveBeenCalled();
  });

  it('starts no login with a malformed challenge', async () => {
    for (const query of [
      '&code_challenge=',
      '&code_challenge=short',
      `&code_challenge=${CHALLENGE}&code_challenge=${CHALLENGE}`,
    ]) {
      expect((await login(query)).status).toBe(400);
    }
    expect(signInSocial).not.toHaveBeenCalled();
  });
});

describe('app login code signing key', () => {
  it('accepts no code in production when SESSION_SECRET is missing', async () => {
    envMock.NODE_ENV = 'production';
    envMock.SESSION_SECRET = null;
    vi.resetModules();
    try {
      const fresh = await import('./mobileTokenExchange.js');
      // Signed with the key the code used to fall back to.
      const code = await signCode('fallback-secret-please-change', 'jti-2');
      redisStrings.set('app-login:code:jti-2', USER.id);

      let result: unknown;
      try {
        result = await (
          fresh.mobileTokenExchange().endpoints.tokenExchangeCode as unknown as Invoke
        )({ body: { code }, context: { internalAdapter } });
      } catch (err) {
        result = err;
      }

      expect(result).toBeInstanceOf(Error);
      expect(internalAdapter.createSession).not.toHaveBeenCalled();
    } finally {
      envMock.NODE_ENV = 'test';
      envMock.SESSION_SECRET = 'test-session-secret';
    }
  });
});
