import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>(),
  open: vi.fn<(url: string) => Promise<void>>(),
  emit: { callback: () => {} },
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }));
vi.mock('@tauri-apps/plugin-shell', () => ({ open: tauri.open }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (event: string, handler: () => void) => {
    expect(event).toBe('login-callback');
    tauri.emit.callback = handler;
    return Promise.resolve(() => {});
  },
}));

/** What the app process holds for the page. */
let waiting: { code: string | null; error: string | null; verifier: string } | null = null;
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const handlers = { success: vi.fn(), restored: vi.fn(), error: vi.fn() };

async function start() {
  vi.resetModules();
  const auth = await import('./desktopAuth');
  await auth.initDesktopAuth(handlers.success, handlers.restored, handlers.error);
  return auth;
}

beforeEach(() => {
  vi.stubGlobal('__TAURI__', {});
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.clearAllMocks();
  waiting = null;
  tauri.open.mockResolvedValue(undefined);
  tauri.invoke.mockImplementation((command) => {
    if (command === 'login_start') return Promise.resolve('CHALLENGE');
    if (command !== 'login_take_callback') return Promise.resolve(null);
    const taken = waiting;
    waiting = null;
    return Promise.resolve(taken);
  });
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ token: 't', user: { id: 'u1' } }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('desktop login', () => {
  it('sends the challenge of the login the app has just opened', async () => {
    const { openDesktopLogin } = await start();
    await openDesktopLogin('gruenes-netz-login');

    const url = new URL(tauri.open.mock.calls[0][0]);
    expect(url.pathname).toMatch(/\/auth\/login$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      source: 'gruenes-netz-login',
      redirectTo: 'gruenerator://auth/callback',
      code_challenge: 'CHALLENGE',
    });
  });

  it('redeems the code together with the verifier and stores the session', async () => {
    await start();
    waiting = { code: 'c', error: null, verifier: 'v' };
    tauri.emit.callback();
    await vi.waitFor(() => expect(handlers.success).toHaveBeenCalledWith({ id: 'u1' }));

    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      code: 'c',
      codeVerifier: 'v',
    });
    expect(tauri.invoke).toHaveBeenCalledWith('session_save', {
      session: { access_token: 't', user: { id: 'u1' }, token_expiry: null },
    });
  });

  it('picks up a callback that came before the page was ready', async () => {
    waiting = { code: 'c', error: null, verifier: 'v' };
    await start();
    expect(handlers.success).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no login is open', async () => {
    await start();
    tauri.emit.callback();
    await vi.waitFor(() =>
      expect(tauri.invoke.mock.calls.filter(([c]) => c === 'login_take_callback')).toHaveLength(2)
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(handlers.error).not.toHaveBeenCalled();
  });

  it('reports an error from the server', async () => {
    waiting = { code: null, error: 'no_session', verifier: 'v' };
    await start();
    expect(handlers.error).toHaveBeenCalledWith('no_session');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
