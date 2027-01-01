import { type MeetingListItem } from '@gruenerator/contracts';
import { toast } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';

import { submitRecording, useSubmissions } from './recorder/submissions';
import { useLocalRecordings } from './recorder/useLocalRecordings';
import { messageOf, useRetryEvaluation } from './useMeetings';

/**
 * Starts a failed evaluation again: from what the server still has, else from
 * the copy on this device, else with a file the person chooses.
 */
export function useTryAgain(
  { id, recordingId, errorStep, hasAudio }: MeetingListItem,
  onUpload: (recordingId: string) => void
): { tryAgain: () => void; isBusy: boolean } {
  const queryClient = useQueryClient();
  const retry = useRetryEvaluation();
  const copy = useLocalRecordings().find((recording) => recording.id === recordingId);
  const isSending = useSubmissions(
    ({ byId }) => !!recordingId && byId[recordingId]?.error === null
  );
  return {
    isBusy: isSending || retry.isPending,
    tryAgain: () => {
      if (errorStep === 'analysis' || hasAudio) {
        retry.mutate(id, { onError: (error) => toast.error(messageOf(error)) });
      } else if (copy) {
        void submitRecording(queryClient, copy.id, async () => copy);
      } else if (recordingId) {
        onUpload(recordingId);
      }
    },
  };
}
