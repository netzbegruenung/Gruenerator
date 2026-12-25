/**
 * Recordings and files on their way to the server. Outside the page, so an
 * upload goes on when somebody looks at something else.
 */
import { type CreateMeetingBody } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { notifyManager, type QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { useAuthStore } from '../../../stores/authStore';
import { uploadAudio } from '../../../utils/audioUpload';
import { failure, MEETINGS_KEY, refreshMeetings } from '../useMeetings';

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

type Details = Pick<CreateMeetingBody, 'source' | 'startedAt' | 'durationSeconds'>;

async function submit(
  queryClient: QueryClient,
  id: string,
  upload: File | null,
  /** Null: there is nothing to send. */
  load: () => Promise<{ file: File; details: Details } | null>
): Promise<void> {
  if (isRunning(id)) return;
  const { signal } = abort;
  const submission: Submission = { id, progress: 0, error: null, file: upload };
  put(submission);
  try {
    const loaded = await load();
    if (!loaded) {
      forgetSubmission(id);
      return;
    }
    const uploadId = await uploadAudio(
      loaded.file,
      (progress) => !signal.aborted && put({ ...submission, progress }),
      signal
    );
    signal.throwIfAborted();
    const res = await getContractsClient().meetings.create({
      body: { recordingId: id, uploadId, consent: true, ...loaded.details },
    });
    if (res.status !== 202) throw failure(res);
    // First the list, so the meeting does not vanish for a moment. A request already
    // on its way would answer without it.
    await queryClient.cancelQueries({ queryKey: MEETINGS_KEY });
    await refreshMeetings(queryClient);
    // After the pages were told about the new list, so there is no moment without either.
    notifyManager.schedule(() => {
      if (!signal.aborted) forgetSubmission(id);
    });
  } catch (error) {
    if (!signal.aborted) {
      const message = error instanceof Error ? error.message : null;
      put({ ...submission, error: message || 'Das hat nicht geklappt.' });
    }
  }
}

/** Under two seconds nothing was said. */
const MIN_SECONDS = 2;

/**
 * Sends a recording of this device; `end` delivers it, for a running one after
 * stopping it. The copy stays until there is a transcript.
 */
export const submitRecording = (
  queryClient: QueryClient,
  id: string,
  end: () => Promise<LocalRecording | null>
): Promise<void> =>
  submit(queryClient, id, null, async () => {
    const recording = await end();
    if (!recording) return null;
    if (recording.seconds < MIN_SECONDS) {
      await discardLocalCopy(recording.source, id);
      toast.error('Die Aufnahme ist zu kurz.');
      return null;
    }
    return {
      file: await readLocalRecording(recording),
      details: {
        source: recording.source,
        startedAt: new Date(recording.startedAt * 1000).toISOString(),
        durationSeconds: recording.seconds,
      },
    };
  });

/** `recordingId`: of the failed meeting this file is for, or a new one. */
export const submitUpload = (
  queryClient: QueryClient,
  recordingId: string,
  file: File
): Promise<void> =>
  submit(queryClient, recordingId, file, async () => ({
    file,
    details: {
      source: 'upload',
      // The closest a file comes to when it was recorded.
      startedAt: new Date(Math.min(file.lastModified, Date.now())).toISOString(),
      durationSeconds: null,
    },
  }));
