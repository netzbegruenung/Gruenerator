import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const disk = new Map<string, unknown>();
const invoke = vi.hoisted(() => vi.fn<(command: string, args?: unknown) => Promise<unknown>>());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const HOUR = 60 * 60 * 1000;

/** The memory lives in the module, so each case starts with a fresh one. */
async function load() {
  vi.resetModules();
  const storage = await import('./desktopSecureStorage');
  const { clearDesktopSession, getDesktopToken } = await import('./desktopAuth');
  return { ...storage, clearDesktopSession, getDesktopToken };
}

const reads = () => invoke.mock.calls.filter(([command]) => command === 'session_load').length;

beforeEach(() => {
  vi.stubGlobal('__TAURI__', {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  localStorage.clear();
  disk.clear();
  vi.clearAllMocks();
  invoke.mockImplementation((command, args) => {
    switch (command) {
      case 'session_load':
        return Promise.resolve(disk.size ? Object.fromEntries(disk) : null);
      case 'session_save':
        disk.clear();
        for (const [key, value] of Object.entries((args as { session: object }).session)) {
          disk.set(key, value);
        }
        return Promise.resolve(null);
      case 'session_clear':
        disk.clear();
        return Promise.resolve(null);
      default:
        return Promise.reject(new Error(`unexpected command ${command}`));
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('desktop token in memory', () => {
  it('reads the file once, also for simultaneous requests', async () => {
    disk.set('access_token', 'old');
    const { getDesktopToken } = await load();

    expect(await Promise.all([getDesktopToken(), getDesktopToken()])).toEqual(['old', 'old']);
    expect(await getDesktopToken()).toBe('old');
    expect(reads()).toBe(1);
  });

  it('checks the expiry on every call', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    disk.set('access_token', 'old');
    disk.set('token_expiry', Date.now() + HOUR);
    const { getDesktopToken } = await load();

    expect(await getDesktopToken()).toBe('old');
    vi.setSystemTime(Date.now() + 2 * HOUR);
    expect(await getDesktopToken()).toBeNull();
  });

  it('uses a saved token at once', async () => {
    disk.set('access_token', 'old');
    const { getDesktopToken, saveSession } = await load();
    await getDesktopToken();

    await saveSession('new', { id: 'u1' }, new Date(Date.now() + HOUR).toISOString());
    expect(await getDesktopToken()).toBe('new');
    expect(disk.get('access_token')).toBe('new');
  });

  it('forgets the token in memory and on disk', async () => {
    disk.set('access_token', 'old');
    const { clearDesktopSession, getDesktopToken } = await load();
    await getDesktopToken();

    await clearDesktopSession();
    expect(await getDesktopToken()).toBeNull();
    expect(disk.has('access_token')).toBe(false);
  });

  it('does not let a read that was under way bring the token back', async () => {
    const { clearTokens, getDesktopToken, getStoredSession } = await load();
    let finish: (value: unknown) => void = () => {};
    invoke.mockImplementation((command) =>
      command === 'session_load'
        ? new Promise((resolve) => (finish = resolve))
        : Promise.resolve(null)
    );
    const reading = getStoredSession();
    await vi.waitFor(() => expect(reads()).toBe(1));

    await clearTokens();
    const old = { access_token: 'old', user: null, token_expiry: null };
    finish(old);

    expect((await reading).token).toBeNull();
    invoke.mockResolvedValue(null);
    expect(await getDesktopToken()).toBeNull();
  });

  it('asks again after a read that found nothing', async () => {
    const { getDesktopToken } = await load();
    expect(await getDesktopToken()).toBeNull();
    disk.set('access_token', 'late');
    expect(await getDesktopToken()).toBe('late');
  });
});
