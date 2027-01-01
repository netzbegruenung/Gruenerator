import { create } from 'zustand';

import { meetingBridge, type MeetingStatus } from '../meetingBridge';

interface MeetingStore extends MeetingStatus {
  /** Recorded seconds up to which other programs were last heard. */
  systemHeardAt: number;
  /** The same for the microphone. */
  micHeardAt: number;
  /** The recording that just ended and is to be evaluated. */
  finishedId: string | null;
  /** What is being recorded gets deleted: a recording that stops now is not sent off. */
  isDiscarding: boolean;
  /** Why the keyboard shortcut does not work. */
  shortcutError: string | null;
  /** Takes over the state of the native side. */
  sync: () => Promise<void>;
  start: () => Promise<void>;
  pause: (paused: boolean) => Promise<void>;
  stop: () => Promise<void>;
  /** Stops the recording and deletes it. */
  discard: () => Promise<void>;
  /** Hands `finishedId` out once. */
  takeFinished: () => string | null;
}

const SILENCE_HINT_SECONDS = 20;

/** Only digital silence counts: a working microphone always picks up some noise. */
const isSilentSince = ({ phase, seconds }: MeetingStatus, heardAt: number) =>
  phase === 'recording' && seconds - heardAt >= SILENCE_HINT_SECONDS;

export const isSystemSilent = (store: MeetingStore): boolean =>
  isSilentSince(store, store.systemHeardAt);

/** Sound arrives, but none from the microphone: muted, or the wrong one. */
export const isMicSilent = (store: MeetingStore): boolean =>
  !store.interrupted && isSilentSince(store, store.micHeardAt);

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
  micHeardAt: 0,
  finishedId: null,
  isDiscarding: false,
  shortcutError: null,

  sync: async () => {
    const status = await meetingBridge.status();
    set((last) => {
      const ended = last.phase !== 'idle' && status.phase === 'idle' && !status.error;
      const isUncounted = status.id !== last.id || status.phase === 'paused';
      const heardAt = (level: number, before: number) =>
        level > 0 || isUncounted ? status.seconds : before;
      return {
        ...status,
        systemHeardAt: heardAt(status.systemLevel, last.systemHeardAt),
        micHeardAt: heardAt(status.micLevel, last.micHeardAt),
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
  discard: async () => {
    const { id, stop } = get();
    set({ isDiscarding: true });
    try {
      await stop();
      if (id) await meetingBridge.discard(id);
    } finally {
      set({ finishedId: null, isDiscarding: false });
    }
  },
  takeFinished: () => {
    const { finishedId } = get();
    if (finishedId) set({ finishedId: null });
    return finishedId;
  },
}));
