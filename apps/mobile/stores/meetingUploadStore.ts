/**
 * Recordings on their way to the server. Outside the screen, so an upload goes on when
 * somebody looks at something else.
 */
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuthStore } from '@gruenerator/shared/stores';
import { type QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { uploadAudio } from '../services/audioUpload';
import { discardRecording, type PickedRecording } from '../services/documentPicker';

export const MEETING_LIST_KEY = ['meetings', 'list'] as const;

export interface MeetingUpload {
  /** The `recordingId`: sending it twice never makes two meetings. */
  id: string;
  file: PickedRecording;
  progress: number;
  /** Set once it failed; trying again starts over. */
  error: string | null;
}

export const useMeetingUploads = create<{ uploads: MeetingUpload[] }>()(() => ({ uploads: [] }));

const put = (upload: MeetingUpload) =>
  useMeetingUploads.setState(({ uploads }) => ({
    uploads: uploads.some(({ id }) => id === upload.id)
      ? uploads.map((other) => (other.id === upload.id ? upload : other))
      : [upload, ...uploads],
  }));

export function forgetMeetingUpload({ id, file }: MeetingUpload): void {
  useMeetingUploads.setState(({ uploads }) => ({
    uploads: uploads.filter((upload) => upload.id !== id),
  }));
  discardRecording(file);
}

let abort = new AbortController();
useAuthStore.subscribe(({ user }, previous) => {
  if (!previous.user || user?.id === previous.user.id) return;
  abort.abort();
  abort = new AbortController();
  useMeetingUploads.getState().uploads.forEach(forgetMeetingUpload);
});

/** Only call it once everybody recorded has agreed. */
export async function sendMeetingUpload(
  queryClient: QueryClient,
  { id, file }: Pick<MeetingUpload, 'id' | 'file'>
): Promise<void> {
  const { signal } = abort;
  const upload: MeetingUpload = { id, file, progress: 0, error: null };
  put(upload);
  try {
    const uploadId = await uploadAudio(
      file,
      (progress) => !signal.aborted && put({ ...upload, progress }),
      signal
    );
    signal.throwIfAborted();
    const res = await getContractsClient().meetings.create({
      body: {
        recordingId: id,
        uploadId,
        source: 'upload',
        // The closest a file comes to when it was recorded.
        startedAt: new Date(Math.min(file.lastModified, Date.now())).toISOString(),
        durationSeconds: null,
        consent: true,
      },
    });
    if (res.status !== 202)
      throw new Error(res.status === 404 ? res.body.error : 'Das hat nicht geklappt.');
    // First the list, so the meeting does not vanish for a moment.
    await queryClient.invalidateQueries({ queryKey: MEETING_LIST_KEY });
    if (!signal.aborted) forgetMeetingUpload(upload);
  } catch (error) {
    if (signal.aborted) return;
    const message = error instanceof Error ? error.message : null;
    put({ ...upload, error: message || 'Das hat nicht geklappt.' });
  }
}
