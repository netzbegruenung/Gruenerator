import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { isMicSilent, isSystemSilent, useMeetingStore } from '../../desktop/stores/meetingStore';
import { evaluationPath } from '../paths';

import { readMicrophoneLevel, useBrowserRecorder } from './browserRecorder';
import { submitRecording } from './submissions';

export interface RunningRecording {
  id: string;
  isPaused: boolean;
  /** The microphone delivers nothing. Only the Mac app goes on by itself. */
  isInterrupted: boolean;
  /** The Mac app also records the other programs, and has not heard them for a while. */
  isSystemSilent: boolean;
  /** The Mac app has not heard the microphone for a while, although it is there. */
  isMicSilent: boolean;
  seconds: number;
  /** Peak of what is being recorded right now, between 0 and 1. */
  readLevel: () => number;
  pause: (paused: boolean) => Promise<void>;
  /** Ends it and sends it off. */
  finish: () => Promise<void>;
  /** Ends it and deletes everything. */
  discard: () => Promise<void>;
}

export function useFinishBrowserRecording(): () => Promise<void> {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return async () => {
    const { id, stop } = useBrowserRecorder.getState();
    if (!id) return;
    void navigate(evaluationPath(id));
    await submitRecording(queryClient, id, async () => {
      const recording = await stop();
      return recording && { source: 'browser', ...recording };
    });
  };
}

/** What is being recorded on this device, by the Mac app or by the browser. */
export function useRunningRecording(): RunningRecording | null {
  const mac = useMeetingStore();
  const browser = useBrowserRecorder();
  const finishBrowser = useFinishBrowserRecording();
  if (mac.phase !== 'idle' && mac.id) {
    const isPaused = mac.phase === 'paused';
    return {
      id: mac.id,
      isPaused,
      isInterrupted: mac.interrupted,
      isSystemSilent: isSystemSilent(mac),
      isMicSilent: isMicSilent(mac),
      seconds: mac.seconds,
      readLevel: () => {
        const { micLevel, systemLevel } = useMeetingStore.getState();
        return Math.max(micLevel, systemLevel);
      },
      pause: mac.pause,
      // `MeetingIndicator` sends it off, as after the shortcut.
      finish: mac.stop,
      discard: mac.discard,
    };
  }
  if ((browser.phase === 'recording' || browser.phase === 'paused') && browser.id) {
    return {
      id: browser.id,
      isPaused: browser.phase === 'paused',
      isInterrupted: false,
      isSystemSilent: false,
      isMicSilent: false,
      seconds: browser.seconds,
      readLevel: readMicrophoneLevel,
      pause: async (paused) => browser.pause(paused),
      finish: finishBrowser,
      discard: browser.discard,
    };
  }
  return null;
}
