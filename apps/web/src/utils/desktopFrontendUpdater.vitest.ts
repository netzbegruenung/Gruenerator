// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
const relaunch = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const ask = vi.hoisted(() => vi.fn(() => Promise.resolve(false)));
const error = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/ui', () => ({ toast: { error } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask }));
vi.mock('./platform', () => ({ isDesktopApp: () => true }));

const HOUR = 60 * 60 * 1000;
const reload = vi.fn();
let served: number | null = null;
let failing: string | null = null;
let phase = 'idle';

const calls = (command: string) =>
  invoke.mock.calls.filter(([name]) => name === `plugin:hotswap|hotswap_${command}`).length;

// The updater keeps its timers and the downloaded package in module state.
async function start() {
  vi.resetModules();
  const updater = await import('./desktopFrontendUpdater');
  const { useDesktopUpdateStore: store } = await import('../stores/desktopUpdateStore');
  await updater.startFrontendUpdates();
  return { ...updater, isReady: () => store.getState().isNewFrontendReady, store };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('location', { reload });
  served = null;
  failing = null;
  phase = 'idle';
  invoke.mockImplementation((command) => {
    if (command === 'meeting_status') return Promise.resolve({ phase });
    if (failing && command.endsWith(failing)) return Promise.reject(new Error('failed'));
    return Promise.resolve(
      command.endsWith('check') ? { available: served !== null, sequence: served } : null
    );
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('desktop frontend updater', () => {
  it('confirms the running frontend, then downloads a new one once and only announces it', async () => {
    served = 5;
    const { isReady } = await start();
    expect(calls('notify_ready')).toBe(1);

    await vi.advanceTimersByTimeAsync(3 * HOUR);

    expect(isReady()).toBe(true);
    expect(calls('check')).toBeGreaterThan(1);
    expect(calls('download')).toBe(1);
    expect(calls('activate')).toBe(0);
    expect(reload).not.toHaveBeenCalled();
  });

  it('announces the next deploy again after "Später"', async () => {
    served = 5;
    const { isReady, store } = await start();
    await vi.advanceTimersByTimeAsync(HOUR);
    store.getState().setNewFrontendReady(false);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(isReady()).toBe(false);

    served = 6;
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(isReady()).toBe(true);
    expect(calls('download')).toBe(2);
  });

  it('tries a failed download again', async () => {
    served = 5;
    failing = 'download';
    const { isReady } = await start();
    await vi.advanceTimersByTimeAsync(HOUR / 2);
    expect(isReady()).toBe(false);

    failing = null;
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(isReady()).toBe(true);
  });

  it('does nothing in an app without the plugin', async () => {
    failing = 'notify_ready';
    const { checkForNewFrontend } = await start();
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    await expect(checkForNewFrontend()).resolves.toBe(false);
    expect(calls('check')).toBe(0);
  });

  it('activates and reloads on click', async () => {
    const { loadNewFrontend } = await start();
    await loadNewFrontend();
    expect(calls('activate')).toBe(1);
    expect(reload).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
  });

  it('stays while a meeting is recorded', async () => {
    const { loadNewFrontend } = await start();
    phase = 'recording';
    await loadNewFrontend();
    expect(error).toHaveBeenCalledWith('Bitte beende zuerst die Meeting-Aufnahme.');
    expect(calls('activate')).toBe(0);
    expect(reload).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it('restarts when it cannot activate', async () => {
    failing = 'activate';
    const { loadNewFrontend } = await start();
    await loadNewFrontend();
    expect(reload).not.toHaveBeenCalled();
    expect(relaunch).toHaveBeenCalledOnce();
  });

  it('asks before leaving unsaved work and leaves the page alone on "Abbrechen"', async () => {
    const { loadNewFrontend } = await start();
    const { warnBeforeLeaving } = await import('@gruenerator/shared/utils/leaveWarning');
    const liftWarning = warnBeforeLeaving();
    try {
      await loadNewFrontend();
      expect(calls('activate')).toBe(0);
      expect(relaunch).not.toHaveBeenCalled();

      ask.mockResolvedValueOnce(true);
      await loadNewFrontend();
      expect(relaunch).toHaveBeenCalledOnce();
      expect(reload).not.toHaveBeenCalled();
    } finally {
      liftWarning();
    }
  });
});
