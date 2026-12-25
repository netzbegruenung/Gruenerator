import { create } from 'zustand';

import { meetingBridge, type MeetingStatus } from '../meetingBridge';

interface MeetingStore extends MeetingStatus {
  /** Recorded seconds up to which other programs were last heard. */
  systemHeardAt: number;
  /** The recording that just ended and is to be evaluated. */
  finishedId: string | null;
  /** The recordings of this Mac are being deleted: one that stops now is not sent off. */
  isSigningOut: boolean;
  /** Why the keyboard shortcut does not work. */
  shortcutError: string | null;
  /** Takes over the state of the native side. */
  sync: () => Promise<void>;
  start: () => Promise<void>;
  pause: (paused: boolean) => Promise<void>;
  stop: () => Promise<void>;
  /** Hands `finishedId` out once. */
  takeFinished: () => string | null;
}

/** The running recording. Rust owns it; this is what the page last heard. */
export const useMeetingStore = create<MeetingStore>()((set, get) => ({
  phase: 'idle',
  id: null,
  seconds: 0,
  micLevel: 0,
  systemLevel: 0,
  interrupted: false,
  error: null,
  systemHeardAt: 0,
  finishedId: null,
  isSigningOut: false,
  shortcutError: null,

  sync: async () => {
    const status = await meetingBridge.status();
    set((last) => {
      const ended = last.phase !== 'idle' && status.phase === 'idle' && !status.error;
      const isHeard = status.systemLevel > 0 || status.id !== last.id || status.phase === 'paused';
      return {
        ...status,
        systemHeardAt: isHeard ? status.seconds : last.systemHeardAt,
        finishedId: ended ? last.id : last.finishedId,
      };
    });
  },
  start: async () => {
    await meetingBridge.start();
    await get().sync();
  },
  pause: async (paused) => {
    await meetingBridge.pause(paused);
    await get().sync();
  },
  stop: async () => {
    try {
      await meetingBridge.stop();
    } finally {
      await get().sync();
    }
  },
  takeFinished: () => {
    const { finishedId } = get();
    if (finishedId) set({ finishedId: null });
    return finishedId;
  },
}));
