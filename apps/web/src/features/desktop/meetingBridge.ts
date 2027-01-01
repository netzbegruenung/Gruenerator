import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export type MeetingPhase = 'idle' | 'recording' | 'paused';

export interface MeetingStatus {
  phase: MeetingPhase;
  id: string | null;
  seconds: number;
  /** Peaks between 0 and 1. */
  micLevel: number;
  systemLevel: number;
  /** The microphone delivers nothing. The recording goes on once it is back. */
  interrupted: boolean;
  /** Why the last recording ended on its own. */
  error: string | null;
}

/** A recording on this computer that nobody has evaluated yet. */
export interface UnfinishedMeeting {
  id: string;
  /** Unix time in seconds. */
  startedAt: number;
  seconds: number;
}

/** The commands of `apps/desktop/src-tauri/src/meeting/mod.rs`. They reject with a German sentence. */
export const meetingBridge = {
  /** False in installed apps from before the feature: they do not know the command. */
  isSupported: () => invoke<boolean>('meeting_support').catch(() => false),
  start: () => invoke<string>('meeting_start'),
  pause: (paused: boolean) => invoke<void>('meeting_pause', { paused }),
  stop: () => invoke<string>('meeting_stop'),
  status: () => invoke<MeetingStatus>('meeting_status'),
  unfinished: () => invoke<UnfinishedMeeting[]>('meeting_unfinished'),
  /** The recording as M4A. */
  read: (id: string) => invoke<ArrayBuffer>('meeting_read', { id }),
  discard: (id: string) => invoke<void>('meeting_discard', { id }),
  /** Rejects when another program already uses it. */
  setShortcut: (enabled: boolean) => invoke<void>('meeting_shortcut', { enabled }),
  /** The shortcut was pressed and nothing is being recorded. */
  onOpen: (listener: () => void): Promise<UnlistenFn> => listen('meeting-open', listener),
  watchCalls: (enabled: boolean) => invoke<void>('meeting_watch_calls', { enabled }),
  /** A call began or ended in another program. */
  onCall: (listener: (isActive: boolean) => void): Promise<UnlistenFn> =>
    listen<boolean>('meeting-call', ({ payload }) => listener(payload)),
  onChanged: (listener: () => void): Promise<UnlistenFn> => listen('meeting-changed', listener),
};

export const meetingError = (error: unknown): string =>
  typeof error === 'string' ? error : 'Die Meeting-Aufnahme reagiert nicht. Starte die App neu.';
