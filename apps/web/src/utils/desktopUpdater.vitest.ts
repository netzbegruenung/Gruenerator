// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const check = vi.hoisted(() => vi.fn());
const relaunch = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const ask = vi.hoisted(() => vi.fn(() => Promise.resolve(false)));
const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
const error = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/ui', () => ({ toast: { error } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve('1.2.0') }));
vi.mock('./platform', () => ({ isDesktopApp: () => true }));

const HOUR = 60 * 60 * 1000;

function fakeUpdate() {
  return {
    version: '1.3.0',
    download: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve()),
    downloadAndInstall: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
  };
}

// The updater keeps its timers and the downloaded update in module state.
async function load() {
  vi.resetModules();
  const updater = await import('./desktopUpdater');
  const { useDesktopUpdateStore: store } = await import('../stores/desktopUpdateStore');
  return { ...updater, store };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // An app from before meeting recordings.
  invoke.mockRejectedValue('command not found');
});
afterEach(() => vi.useRealTimers());

describe('desktop updater', () => {
  it('only downloads in the background and never installs on its own', async () => {
    const update = fakeUpdate();
    check.mockResolvedValue(update);
    const { initAutoUpdater, store } = await load();

    initAutoUpdater();
    await vi.advanceTimersByTimeAsync(3 * HOUR);

    expect(store.getState().status).toBe('ready');
    expect(update.download).toHaveBeenCalledOnce();
    expect(update.install).not.toHaveBeenCalled();
    expect(update.downloadAndInstall).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it('installs and restarts on click, also after the banner remounted', async () => {
    const update = fakeUpdate();
    check.mockResolvedValue(update);
    const { initAutoUpdater, installUpdate } = await load();
    initAutoUpdater();
    await vi.advanceTimersByTimeAsync(HOUR);
    initAutoUpdater();
    await vi.advanceTimersByTimeAsync(HOUR);

    await installUpdate();

    expect(update.download).toHaveBeenCalledOnce();
    expect(update.install).toHaveBeenCalledOnce();
    expect(update.install.mock.invocationCallOrder[0]).toBeLessThan(
      relaunch.mock.invocationCallOrder[0]
    );
    expect(ask).not.toHaveBeenCalled();
  });

  it('does not install while a meeting is recorded', async () => {
    const update = fakeUpdate();
    check.mockResolvedValue(update);
    const { checkAndDownloadUpdate, installUpdate, store } = await load();
    await checkAndDownloadUpdate();

    for (const phase of ['recording', 'paused']) {
      invoke.mockResolvedValue({ phase });
      await installUpdate();
      expect(error).toHaveBeenLastCalledWith('Bitte beende zuerst die Meeting-Aufnahme.');
    }
    expect(update.install).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
    expect(store.getState().status).toBe('ready');

    invoke.mockResolvedValue({ phase: 'idle' });
    await installUpdate();
    expect(update.install).toHaveBeenCalledOnce();
  });

  it('asks before installing over unsaved work', async () => {
    const update = fakeUpdate();
    check.mockResolvedValue(update);
    const { checkAndDownloadUpdate, installUpdate, store } = await load();
    await checkAndDownloadUpdate();
    const { warnBeforeLeaving } = await import('@gruenerator/shared/utils/leaveWarning');
    const liftWarning = warnBeforeLeaving();
    // Listeners like this clean up for a page that is going away (the subtitler deletes
    // its upload), so asking must not trigger them.
    const cleanup = vi.fn();
    window.addEventListener('beforeunload', cleanup);

    try {
      await installUpdate();
      expect(ask).toHaveBeenCalledOnce();
      expect(update.install).not.toHaveBeenCalled();
      expect(cleanup).not.toHaveBeenCalled();
      expect(store.getState().status).toBe('ready');

      ask.mockResolvedValueOnce(true);
      await installUpdate();
      expect(update.install).toHaveBeenCalledOnce();
    } finally {
      liftWarning();
      window.removeEventListener('beforeunload', cleanup);
    }
  });

  it('stays silent about a failed background download and retries it at the next hourly check', async () => {
    const failing = fakeUpdate();
    failing.download.mockRejectedValueOnce(new Error('offline'));
    const working = fakeUpdate();
    check.mockResolvedValueOnce(failing).mockResolvedValue(working);
    const { initAutoUpdater, store } = await load();

    initAutoUpdater();
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(store.getState()).toMatchObject({ status: 'idle', error: null });

    await vi.advanceTimersByTimeAsync(1);
    expect(store.getState().status).toBe('ready');
    expect(store.getState().isUpdateDismissed).toBe(false);
    expect(failing.close).toHaveBeenCalledOnce();
  });

  it('shows a failed download to someone who asked for updates', async () => {
    const failing = fakeUpdate();
    failing.download.mockRejectedValue(new Error('offline'));
    check.mockResolvedValue(failing);
    const { manualCheckForUpdates, store } = await load();

    await manualCheckForUpdates();

    expect(store.getState()).toMatchObject({ status: 'error', error: 'offline' });
  });

  it('shows the failure when someone asks while the background download runs', async () => {
    const failing = fakeUpdate();
    let fail = (_error: Error) => {};
    failing.download.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    check.mockResolvedValue(failing);
    const { checkAndDownloadUpdate, manualCheckForUpdates, store } = await load();

    const background = checkAndDownloadUpdate();
    await vi.waitFor(() => expect(store.getState().status).toBe('downloading'));
    expect(store.getState().isBackgroundUpdate).toBe(true);
    await manualCheckForUpdates();
    expect(store.getState().isBackgroundUpdate).toBe(false);
    fail(new Error('offline'));
    await background;

    expect(failing.download).toHaveBeenCalledOnce();
    expect(store.getState().status).toBe('error');
  });

  it('does not download again when asked for updates while one is ready', async () => {
    const update = fakeUpdate();
    check.mockResolvedValue(update);
    const { checkAndDownloadUpdate, manualCheckForUpdates, store } = await load();
    await checkAndDownloadUpdate();
    store.getState().dismissUpdate();

    await manualCheckForUpdates();

    expect(update.download).toHaveBeenCalledOnce();
    expect(store.getState()).toMatchObject({ status: 'ready', isUpdateDismissed: false });
  });
});
