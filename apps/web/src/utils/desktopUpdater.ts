/**
 * Desktop (Tauri) Auto-Updater Service
 * Handles background checking, downloading, and installing of app updates
 */

import { hasLeaveWarning } from '@gruenerator/shared/utils/leaveWarning';
import { toast } from '@gruenerator/ui';

import { useDesktopUpdateStore, type UpdateInfo } from '../stores/desktopUpdateStore';

import { isDesktopApp } from './platform';

import type { Update } from '@tauri-apps/plugin-updater';

let updateInstance: Update | null = null;
let isAutoUpdaterRunning = false;

export const CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
export const STARTUP_DELAY_MS = 10 * 1000; // 10 seconds after app start

/**
 * Check for available updates
 * @param silent If true, doesn't update status to 'checking' (for background checks)
 */
export async function checkForUpdates(silent = false): Promise<boolean> {
  if (!isDesktopApp()) return false;

  const store = useDesktopUpdateStore.getState();

  if (!silent) {
    store.setStatus('checking');
  }

  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const { getVersion } = await import('@tauri-apps/api/app');

    const currentVersion = await getVersion();
    const update = await check();

    store.setLastCheckTime(Date.now());

    if (update) {
      // Release the download of an earlier attempt.
      void updateInstance?.close().catch(() => {});
      updateInstance = update;

      const updateInfo: UpdateInfo = {
        version: update.version,
        currentVersion,
        date: update.date,
        body: update.body,
      };

      store.setUpdateInfo(updateInfo);
      store.setStatus('available');

      console.log(`[Updater] Update available: ${currentVersion} → ${update.version}`);
      return true;
    } else {
      store.setStatus('up-to-date');
      console.log('[Updater] App is up to date');
      return false;
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Updater] Check failed:', errorMessage);

    if (!silent) {
      store.setError(errorMessage);
    }
    return false;
  }
}

/**
 * Download the available update in the background. Installing is a separate step
 * (`installUpdate`): on Windows it closes the app at once.
 */
export async function downloadUpdate(): Promise<boolean> {
  if (!isDesktopApp() || !updateInstance) {
    console.warn('[Updater] No update available to download');
    return false;
  }

  const store = useDesktopUpdateStore.getState();
  store.setStatus('downloading');
  store.setDownloadProgress(0);

  let totalBytes = 0;
  let downloadedBytes = 0;

  try {
    await updateInstance.download((event) => {
      switch (event.event) {
        case 'Started':
          totalBytes = event.data.contentLength || 0;
          console.log(`[Updater] Download started: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
          break;
        case 'Progress':
          downloadedBytes += event.data.chunkLength;
          const progress = totalBytes > 0 ? (downloadedBytes / totalBytes) * 100 : 0;
          store.setDownloadProgress(Math.round(progress));
          break;
        case 'Finished':
          store.setDownloadProgress(100);
          console.log('[Updater] Download finished');
          break;
      }
    });

    store.setStatus('ready');
    // A dismissed error banner must not hide the retry that succeeded.
    useDesktopUpdateStore.setState({ isUpdateDismissed: false });
    console.log('[Updater] Update ready to install');
    return true;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Download failed';
    console.error('[Updater] Download failed:', errorMessage);
    // Read now: someone may have asked for updates while this was downloading.
    if (useDesktopUpdateStore.getState().isBackgroundUpdate) {
      store.setStatus('idle');
    } else {
      store.setError(errorMessage);
    }
    return false;
  }
}

/** A restart would cut the recording short. Says so and returns true. */
export async function isKeptByMeeting(): Promise<boolean> {
  const { meetingBridge } = await import('../features/desktop/meetingBridge');
  // Installed apps from before the feature reject the command.
  const status = await meetingBridge.status().catch(() => null);
  // Where the app cannot record itself, its window does it as a browser would.
  const { useBrowserRecorder } = await import('../features/meetings/recorder/browserRecorder');
  const isRecording =
    (!!status && status.phase !== 'idle') || useBrowserRecorder.getState().phase !== 'idle';
  if (!isRecording) return false;
  toast.error('Bitte beende zuerst die Meeting-Aufnahme.');
  return true;
}

export async function confirmLeavingUnsavedWork(): Promise<boolean> {
  if (!hasLeaveWarning()) return true;

  const { ask } = await import('@tauri-apps/plugin-dialog');
  return ask('Deine letzten Änderungen sind noch nicht gespeichert. Trotzdem neu starten?', {
    title: 'Update installieren',
    kind: 'warning',
    okLabel: 'Neu starten',
    cancelLabel: 'Abbrechen',
  });
}

/**
 * Install the downloaded update and restart. On Windows `install()` never
 * returns: it exits the app and the installer starts the new version.
 */
export async function installUpdate(): Promise<void> {
  if (!isDesktopApp() || !updateInstance) return;

  const store = useDesktopUpdateStore.getState();

  try {
    if (await isKeptByMeeting()) return;
    if (!(await confirmLeavingUnsavedWork())) return;
    store.setStatus('installing');
    await updateInstance.install();
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Install failed';
    console.error('[Updater] Install failed:', errorMessage);
    store.setError(errorMessage);
  }
}

/**
 * Check and download update automatically (fire-and-forget). Shows nothing until
 * the update is ready; a failure is retried at the next check.
 */
export async function checkAndDownloadUpdate(): Promise<void> {
  useDesktopUpdateStore.setState({ isBackgroundUpdate: true });
  const hasUpdate = await checkForUpdates(true);
  if (hasUpdate) {
    await downloadUpdate();
  }
}

/**
 * Start the periodic background checks. Runs once per app start; later calls
 * (the banner remounts with the page layout) do nothing, so a downloaded update
 * survives navigation.
 */
export function initAutoUpdater(): void {
  if (!isDesktopApp() || isAutoUpdaterRunning) return;
  isAutoUpdaterRunning = true;

  const tick = () => {
    const { status } = useDesktopUpdateStore.getState();
    if (status === 'idle' || status === 'up-to-date' || status === 'error') {
      void checkAndDownloadUpdate();
    }
  };
  setTimeout(tick, STARTUP_DELAY_MS);
  setInterval(tick, CHECK_INTERVAL_MS);
}

/**
 * Get the current app version
 */
export async function getCurrentVersion(): Promise<string> {
  if (!isDesktopApp()) return 'web';

  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return 'unknown';
  }
}

/**
 * Manually trigger an update check (from menu or settings)
 * This resets the dismissed state so the notification will show again
 */
export async function manualCheckForUpdates(): Promise<void> {
  if (!isDesktopApp()) return;

  const store = useDesktopUpdateStore.getState();

  // Already under way: show the banner again instead of starting a second download.
  if (['downloading', 'ready', 'installing'].includes(store.status)) {
    useDesktopUpdateStore.setState({ isUpdateDismissed: false, isBackgroundUpdate: false });
    return;
  }

  // Reset state to allow notification to show
  store.reset();

  // Perform the check (not silent, shows "checking" status)
  const hasUpdate = await checkForUpdates(false);

  if (hasUpdate) {
    // Automatically start downloading
    await downloadUpdate();
  }
}
