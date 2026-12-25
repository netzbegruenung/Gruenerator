import { type MeetingListItem } from '@gruenerator/contracts';
import { Button, cn, toast, useConfirm } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { formatDay, formatDuration } from '../formatMeeting';
import { submitRecording, useSubmissions } from '../recorder/submissions';
import { useLocalRecordings } from '../recorder/useLocalRecordings';
import {
  isProcessing,
  meetingPath,
  messageOf,
  useRemoveMeeting,
  useRetryAnalysis,
} from '../useMeetings';

const row = 'block border-0 border-b border-solid border-grey-200 py-4 dark:border-grey-700';

function Texts({ meeting, line }: { meeting: MeetingListItem; line: string | null }) {
  const isBusy = isProcessing(meeting);
  return (
    <>
      <span className="flex items-baseline justify-between gap-4">
        <strong className="min-w-0 text-lg break-words max-md:text-[17px]">{meeting.title}</strong>
        {isBusy ? (
          <strong className="shrink-0 text-sm text-primary-700 dark:text-primary-200">
            Wird erstellt
          </strong>
        ) : (
          <span className="shrink-0 text-sm text-muted-foreground">
            {formatDay(meeting.startedAt)}
            {meeting.durationSeconds !== null && (
              <span className="max-md:hidden">, {formatDuration(meeting.durationSeconds)}</span>
            )}
          </span>
        )}
      </span>
      {line && <span className="mt-0.5 block truncate text-muted-foreground">{line}</span>}
    </>
  );
}

function FailedActions({
  meeting,
  onUpload,
}: {
  meeting: MeetingListItem;
  onUpload: (recordingId: string) => void;
}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const retry = useRetryAnalysis();
  const remove = useRemoveMeeting();
  const { recordingId } = meeting;
  const copy = useLocalRecordings().find(({ id }) => id === recordingId);
  const isSending = useSubmissions(
    ({ byId }) => !!recordingId && byId[recordingId]?.error === null
  );

  const tryAgain = () => {
    if (meeting.errorStep === 'analysis') {
      retry.mutate(meeting.id, { onError: (error) => toast.error(messageOf(error)) });
    } else if (copy) {
      void submitRecording(queryClient, copy);
    } else if (recordingId) {
      onUpload(recordingId);
    }
  };
  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Meeting löschen?',
      description: `„${meeting.title}“ kommt in den Papierkorb. Die Aufnahme auf diesem Gerät wird gelöscht.`,
    });
    if (confirmed) remove.mutate(meeting, { onError: (error) => toast.error(messageOf(error)) });
  };

  return (
    <div className="mt-2 flex flex-wrap gap-sm">
      <Button size="sm" disabled={isSending || retry.isPending} onClick={tryAgain}>
        Nochmal versuchen
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={isSending || remove.isPending}
        onClick={() => void handleDelete()}
      >
        Löschen
      </Button>
    </div>
  );
}

/** One meeting in the list. Only a finished one can be opened. */
export function MeetingRow({
  meeting,
  onUpload,
}: {
  meeting: MeetingListItem;
  onUpload: (recordingId: string) => void;
}) {
  if (meeting.status === 'ready') {
    return (
      <li>
        <Link
          to={meetingPath(meeting)}
          className={cn(row, 'text-foreground no-underline hover:bg-hover-alt')}
        >
          <Texts meeting={meeting} line={meeting.preview} />
        </Link>
      </li>
    );
  }
  if (isProcessing(meeting)) {
    return (
      <li className={row}>
        <Texts meeting={meeting} line="Zusammenfassung und Aufgaben sind gleich fertig." />
      </li>
    );
  }
  return (
    <li className={row}>
      <Texts meeting={meeting} line={null} />
      <p className="m-0 mt-0.5 text-red-700 dark:text-red-400">{meeting.error}</p>
      {meeting.isOwner && <FailedActions meeting={meeting} onUpload={onUpload} />}
    </li>
  );
}
