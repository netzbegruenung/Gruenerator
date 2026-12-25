import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { useAuthStore } from '../../../stores/authStore';
import { isDesktopApp } from '../../../utils/platform';
import { meetingBridge } from '../../desktop/meetingBridge';
import { useMeetingStore } from '../../desktop/stores/meetingStore';
import { useMeetings } from '../useMeetings';

import { useBrowserRecorder } from './browserRecorder';
import { discardLocalCopy, listLocalRecordings, type LocalRecording } from './localRecordings';

export const LOCAL_RECORDINGS_KEY = ['meeting-recordings'] as const;
const NONE: LocalRecording[] = [];

/** Whether the Mac app records here, with the sound of the others. Null until that is known. */
export function useMacRecorder(): boolean | null {
  const { data } = useQuery({
    queryKey: ['mac-recorder'],
    queryFn: () => meetingBridge.isSupported(),
    enabled: isDesktopApp(),
    staleTime: Infinity,
  });
  return isDesktopApp() ? (data ?? null) : false;
}

/** What this device still holds for this account. Read again whenever a recording ends. */
export function useLocalRecordings(): LocalRecording[] {
  const userId = useAuthStore((store) => store.user?.id ?? null);
  const canRecord = useCanSeeAdminTools();
  const hasMacRecorder = useMacRecorder();
  const macPhase = useMeetingStore((store) => store.phase);
  const browserPhase = useBrowserRecorder((store) => store.phase);
  const { data } = useQuery({
    queryKey: [...LOCAL_RECORDINGS_KEY, userId, hasMacRecorder, macPhase, browserPhase],
    queryFn: () => listLocalRecordings(userId ?? '', hasMacRecorder ?? false),
    enabled: canRecord && userId !== null && hasMacRecorder !== null,
    staleTime: 0,
    // Never the recordings of the account before.
    placeholderData: (last, query) => (query?.queryKey[1] === userId ? last : undefined),
  });
  return data ?? NONE;
}

/** Deletes the copy on this device as soon as the server has the transcript. */
export function useDiscardTranscribed(): void {
  const queryClient = useQueryClient();
  const recordings = useLocalRecordings();
  const { data: meetings } = useMeetings('', recordings.length > 0);
  useEffect(() => {
    const transcribed = recordings.filter(({ id }) => {
      const meeting = meetings?.find(({ recordingId }) => recordingId === id);
      return (
        !!meeting && meeting.status !== 'transcribing' && meeting.errorStep !== 'transcription'
      );
    });
    if (transcribed.length === 0) return;
    void Promise.all(transcribed.map(({ source, id }) => discardLocalCopy(source, id)))
      .catch(console.error)
      .then(() => queryClient.invalidateQueries({ queryKey: LOCAL_RECORDINGS_KEY }));
  }, [recordings, meetings, queryClient]);
}
