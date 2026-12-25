import { type MeetingListItem } from '@gruenerator/contracts';
import { Button, cn, toast, useConfirm } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { formatDay, formatDuration } from '../formatMeeting';
import { evaluationPath, meetingPath } from '../paths';
import { isProcessing, messageOf, useRemoveMeeting } from '../useMeetings';
import { useTryAgain } from '../useTryAgain';

const row = 'block border-0 border-b border-solid border-grey-200 py-4 dark:border-grey-700';

function Texts({ meeting, line }: { meeting: MeetingListItem; line: string | null }) {
  const isBusy = isProcessing(meeting);
  const isWaiting = meeting.status === 'ready' && meeting.isOwner && !meeting.isReviewed;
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
            <span className={cn(isWaiting && 'max-md:hidden')}>{formatDay(meeting.startedAt)}</span>
            {isWaiting ? (
              <>
                <span className="max-md:hidden">, </span>
                <strong className="text-primary-700 dark:text-primary-200">
                  Noch nicht geprüft
                </strong>
              </>
            ) : (
              meeting.durationSeconds !== null && (
                <span className="max-md:hidden">, {formatDuration(meeting.durationSeconds)}</span>
              )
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
  const confirm = useConfirm();
  const remove = useRemoveMeeting();
  const { tryAgain, isBusy } = useTryAgain(meeting, onUpload);
  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Meeting löschen?',
      description: `„${meeting.title}“ kommt in den Papierkorb. Die Aufnahme auf diesem Gerät wird gelöscht.`,
    });
    if (confirmed) remove.mutate(meeting, { onError: (error) => toast.error(messageOf(error)) });
  };

  return (
    <div className="mt-2 flex flex-wrap gap-sm">
      <Button size="sm" className="min-h-11" disabled={isBusy} onClick={tryAgain}>
        Nochmal versuchen
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="min-h-11"
        disabled={isBusy || remove.isPending}
        onClick={() => void handleDelete()}
      >
        Löschen
      </Button>
    </div>
  );
}

/** One meeting in the list; one that is being created leads to its evaluation. */
export function MeetingRow({
  meeting,
  onUpload,
}: {
  meeting: MeetingListItem;
  onUpload: (recordingId: string) => void;
}) {
  const isBusy = isProcessing(meeting);
  if (meeting.status === 'ready' || (isBusy && meeting.recordingId)) {
    return (
      <li>
        <Link
          to={isBusy ? evaluationPath(meeting.recordingId ?? '') : meetingPath(meeting)}
          className={cn(row, 'text-foreground no-underline hover:bg-hover-alt')}
        >
          <Texts
            meeting={meeting}
            line={isBusy ? 'Zusammenfassung und Aufgaben sind gleich fertig.' : meeting.preview}
          />
        </Link>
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
