/**
 * Recordings and files on their way to the server. Outside the page, so an
 * upload goes on when somebody looks at something else.
 */
import { type CreateMeetingBody } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { type QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { useAuthStore } from '../../../stores/authStore';
import { uploadAudio } from '../../../utils/audioUpload';
import { failure, refreshMeetings } from '../useMeetings';

import { discardLocalCopy, type LocalRecording, readLocalRecording } from './localRecordings';

export interface Submission {
  /** The `recordingId`: sending it twice never makes two meetings. */
  id: string;
  progress: number;
  /** Set once it failed; trying again starts over. */
  error: string | null;
  /** Only for uploads: nothing else on this device still has it. */
  file: File | null;
}

export const useSubmissions = create<{ byId: Record<string, Submission> }>()(() => ({ byId: {} }));

const put = (submission: Submission) =>
  useSubmissions.setState(({ byId }) => ({ byId: { ...byId, [submission.id]: submission } }));

export const forgetSubmission = (id: string): void =>
  useSubmissions.setState(({ byId: { [id]: _gone, ...byId } }) => ({ byId }));

const isRunning = (id: string) => useSubmissions.getState().byId[id]?.error === null;

let abort = new AbortController();
useAuthStore.subscribe(({ user }, previous) => {
  if (user?.id === previous.user?.id || !previous.user) return;
  abort.abort();
  abort = new AbortController();
  useSubmissions.setState({ byId: {} });
});

const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
useSubmissions.subscribe(({ byId }) => {
  if (Object.values(byId).some(({ error }) => error === null)) {
    window.addEventListener('beforeunload', warnBeforeLeaving);
  } else {
    window.removeEventListener('beforeunload', warnBeforeLeaving);
  }
});

type Details = Pick<CreateMeetingBody, 'source' | 'startedAt' | 'durationSeconds' | 'notes'>;

async function submit(
  queryClient: QueryClient,
  id: string,
  upload: File | null,
  load: () => Promise<{ file: File; details: Details }>
): Promise<void> {
  if (isRunning(id)) return;
  const { signal } = abort;
  const submission: Submission = { id, progress: 0, error: null, file: upload };
  put(submission);
  try {
    const { file, details } = await load();
    const uploadId = await uploadAudio(
      file,
      (progress) => !signal.aborted && put({ ...submission, progress }),
      signal
    );
    signal.throwIfAborted();
    const res = await getContractsClient().meetings.create({
      body: { recordingId: id, uploadId, consent: true, ...details },
    });
    if (res.status !== 202) throw failure(res);
    // First the list, so the meeting does not vanish for a moment.
    await refreshMeetings(queryClient);
    if (!signal.aborted) forgetSubmission(id);
  } catch (error) {
    if (!signal.aborted) {
      const message = error instanceof Error ? error.message : null;
      put({ ...submission, error: message || 'Das hat nicht geklappt.' });
    }
  }
}

/** Under two seconds nothing was said. */
const MIN_SECONDS = 2;

/** Sends a recording of this device. The copy stays until there is a transcript. */
export async function submitRecording(
  queryClient: QueryClient,
  recording: LocalRecording
): Promise<void> {
  if (recording.seconds < MIN_SECONDS) {
    await discardLocalCopy(recording.source, recording.id);
    toast.error('Die Aufnahme ist zu kurz.');
    return;
  }
  await submit(queryClient, recording.id, null, async () => {
    const { file, notes } = await readLocalRecording(recording);
    return {
      file,
      details: {
        source: recording.source,
        startedAt: new Date(recording.startedAt * 1000).toISOString(),
        durationSeconds: recording.seconds,
        notes,
      },
    };
  });
}

/** `recordingId`: the failed meeting this file is for, or null for a new one. */
export const submitUpload = (
  queryClient: QueryClient,
  file: File,
  recordingId: string | null
): Promise<void> =>
  submit(queryClient, recordingId ?? crypto.randomUUID(), file, async () => ({
    file,
    details: {
      source: 'upload',
      // The closest a file comes to when it was recorded.
      startedAt: new Date(Math.min(file.lastModified, Date.now())).toISOString(),
      durationSeconds: null,
      notes: null,
    },
  }));
