import { type MeetingListItem } from '@gruenerator/contracts';
import {
  Button,
  cn,
  EntryContent,
  entryRow,
  entryRowLink,
  RecordingThumb,
  toast,
  useConfirm,
} from '@gruenerator/ui';
import { useId, useState } from 'react';
import { PiWarningCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { formatDay } from '../formatMeeting';
import { evaluationPath, meetingPath } from '../paths';
import { isProcessing, messageOf, useRemoveMeeting } from '../useMeetings';
import { useTryAgain } from '../useTryAgain';

import { quietButton } from './buttons';

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function Texts({ meeting, kind }: { meeting: MeetingListItem; kind: string | null }) {
  const isWaiting = meeting.status === 'ready' && meeting.isOwner && !meeting.isReviewed;
  return (
    <EntryContent
      thumb={<RecordingThumb />}
      title={meeting.title}
      mark={
        isWaiting ? (
          <span title="Noch nicht geprüft" className="ml-2.5 shrink-0">
            <span
              aria-hidden
              className="block size-2 rounded-full bg-primary-600 dark:bg-primary-300"
            />
            <span className="sr-only">Noch nicht geprüft</span>
          </span>
        ) : meeting.status === 'failed' ? (
          <span title="Hat nicht geklappt" className="ml-2 shrink-0">
            <PiWarningCircle aria-hidden className="size-5 text-red-700 dark:text-red-400" />
            <span className="sr-only">Hat nicht geklappt</span>
          </span>
        ) : null
      }
    >
      {kind && `${kind} · `}
      {formatDay(meeting.startedAt)}, {formatTime(meeting.startedAt)} Uhr
      {isProcessing(meeting) && ' · Wird erstellt'}
    </EntryContent>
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
      <Button variant="brand-outline" className={quietButton} disabled={isBusy} onClick={tryAgain}>
        Nochmal versuchen
      </Button>
      <Button
        variant="brand-ghost"
        className={quietButton}
        disabled={isBusy || remove.isPending}
        onClick={() => void handleDelete()}
      >
        Löschen
      </Button>
    </div>
  );
}

/** What went wrong and what to do about it stays folded away until somebody asks. */
function FailedRow({
  meeting,
  kind,
  onUpload,
}: {
  meeting: MeetingListItem;
  kind: string | null;
  onUpload: (recordingId: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? detailsId : undefined}
        onClick={() => setIsOpen((open) => !open)}
        className={cn(
          entryRowLink,
          'w-[calc(100%+2rem)] cursor-pointer border-none bg-transparent text-left font-[inherit] max-md:w-[calc(100%+1.5rem)]'
        )}
      >
        <Texts meeting={meeting} kind={kind} />
      </button>
      {isOpen && (
        <div id={detailsId} className="pb-4 pl-15">
          <p className="m-0 text-sm text-red-700 dark:text-red-400">{meeting.error}</p>
          {meeting.isOwner && <FailedActions meeting={meeting} onUpload={onUpload} />}
        </div>
      )}
    </li>
  );
}

/** One meeting in the list; one that is being created leads to its evaluation. */
export function MeetingRow({
  meeting,
  kind,
  onUpload,
}: {
  meeting: MeetingListItem;
  /** Named where polls stand next to it. */
  kind: string | null;
  onUpload: (recordingId: string) => void;
}) {
  const isBusy = isProcessing(meeting);
  if (meeting.status === 'ready' || (isBusy && meeting.recordingId)) {
    return (
      <li>
        <Link
          to={isBusy ? evaluationPath(meeting.recordingId ?? '') : meetingPath(meeting)}
          className={entryRowLink}
        >
          <Texts meeting={meeting} kind={kind} />
        </Link>
      </li>
    );
  }
  if (isBusy) {
    return (
      <li>
        <div className={entryRow}>
          <Texts meeting={meeting} kind={kind} />
        </div>
      </li>
    );
  }
  return <FailedRow meeting={meeting} kind={kind} onUpload={onUpload} />;
}
