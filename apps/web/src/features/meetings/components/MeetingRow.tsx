import { type MeetingListItem } from '@gruenerator/contracts';
import { Button, cn, toast, useConfirm } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { formatDay } from '../formatMeeting';
import { evaluationPath, meetingPath } from '../paths';
import { isProcessing, messageOf, useRemoveMeeting } from '../useMeetings';
import { useTryAgain } from '../useTryAgain';

/** A row in the card that holds a list; the line sits above every row but the first. */
export const listRow =
  'block border-0 border-t border-solid border-grey-100 px-6 py-4 text-widget group-first/row:border-t-0 max-md:px-5 dark:border-grey-800';

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function Texts({ meeting }: { meeting: MeetingListItem }) {
  const isWaiting = meeting.status === 'ready' && meeting.isOwner && !meeting.isReviewed;
  return (
    <span className="flex items-center justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-widget-title leading-snug break-words">{meeting.title}</span>
        <span className="mt-1 block text-sm text-muted-foreground">
          {formatDay(meeting.startedAt)}, {formatTime(meeting.startedAt)} Uhr
        </span>
      </span>
      {isProcessing(meeting) && (
        <span className="shrink-0 text-sm text-muted-foreground">Wird erstellt</span>
      )}
      {isWaiting && (
        <span title="Noch nicht geprüft" className="shrink-0">
          <span
            aria-hidden
            className="block size-2.5 rounded-full bg-primary-600 dark:bg-primary-300"
          />
          <span className="sr-only">Noch nicht geprüft</span>
        </span>
      )}
    </span>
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
    <div className="mt-3 flex flex-wrap gap-2">
      <Button
        variant="brand-outline"
        className="h-11 px-5 text-widget font-normal"
        disabled={isBusy}
        onClick={tryAgain}
      >
        Nochmal versuchen
      </Button>
      <Button
        variant="brand-ghost"
        className="h-11 px-5 text-widget font-normal"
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
      <li className="group/row">
        <Link
          to={isBusy ? evaluationPath(meeting.recordingId ?? '') : meetingPath(meeting)}
          className={cn(listRow, 'text-foreground no-underline hover:bg-background-alt')}
        >
          <Texts meeting={meeting} />
        </Link>
      </li>
    );
  }
  return (
    <li className="group/row">
      <div className={listRow}>
        <Texts meeting={meeting} />
        <p className="m-0 mt-1 text-red-700 dark:text-red-400">{meeting.error}</p>
        {meeting.isOwner && <FailedActions meeting={meeting} onUpload={onUpload} />}
      </div>
    </li>
  );
}
