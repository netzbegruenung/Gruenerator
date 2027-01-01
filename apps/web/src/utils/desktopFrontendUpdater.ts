/**
 * Desktop app: loads the frontend of the latest web deploy in the background, so
 * most changes arrive without a new app version. The plugin side, and what happens
 * to a package that does not start, is in apps/desktop/src-tauri/src/ota.rs.
 */

import { hasLeaveWarning } from '@gruenerator/shared/utils/leaveWarning';

import { useDesktopUpdateStore } from '../stores/desktopUpdateStore';

import {
  CHECK_INTERVAL_MS,
  confirmLeavingUnsavedWork,
  isKeptByMeeting,
  STARTUP_DELAY_MS,
} from './desktopUpdater';
import { isDesktopApp } from './platform';

interface CheckResult {
  available: boolean;
  sequence: number | null;
}

let isRunning = false;
let downloadedSequence: number | null = null;
let currentCheck: Promise<boolean> | null = null;

async function hotswap<T>(command: string): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(`plugin:hotswap|hotswap_${command}`);
}

async function checkAndDownload(): Promise<boolean> {
  try {
    const { available, sequence } = await hotswap<CheckResult>('check');
    if (available && sequence !== downloadedSequence) {
      await hotswap('download');
      downloadedSequence = sequence;
      useDesktopUpdateStore.getState().setNewFrontendReady(true);
    }
  } catch (error) {
    // Offline or a broken download: the next check tries again.
    console.warn('[FrontendUpdater] Check failed:', error);
  }
  return downloadedSequence !== null;
}

/** True when a newer frontend is downloaded and waiting. */
export function checkForNewFrontend(): Promise<boolean> {
  if (!isRunning) return Promise.resolve(false);
  currentCheck ??= checkAndDownload().finally(() => {
    currentCheck = null;
  });
  return currentCheck;
}

/**
 * Call once the app has rendered: tells the shell that this frontend works, then
 * looks for newer ones. Builds without frontend updates (local ones, a second
 * running instance) have no plugin, so the first call fails and nothing starts.
 */
export async function startFrontendUpdates(): Promise<void> {
  if (!isDesktopApp() || isRunning) return;
  try {
    await hotswap('notify_ready');
  } catch {
    return;
  }
  isRunning = true;
  setTimeout(() => void checkForNewFrontend(), STARTUP_DELAY_MS);
  setInterval(() => void checkForNewFrontend(), CHECK_INTERVAL_MS);
}

/** Switches to the downloaded frontend. The next app start does it as well. */
export async function loadNewFrontend(): Promise<void> {
  if (await isKeptByMeeting()) return;
  if (!hasLeaveWarning()) {
    try {
      await hotswap('activate');
      window.location.reload();
      return;
    } catch (error) {
      console.warn('[FrontendUpdater] Activation failed, restarting instead:', error);
    }
  } else if (!(await confirmLeavingUnsavedWork())) {
    return;
  }
  // With unsaved work a reload would ask a second time, and staying on the page
  // then would leave it without its files. A restart does not ask.
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}
