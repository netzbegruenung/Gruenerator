import { Button, ProgressBar, useConfirm } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { formatPosition } from '../formatMeeting';
import { evaluationPath } from '../paths';
import { discardLocalCopy, type LocalRecording } from '../recorder/localRecordings';
import {
  forgetSubmission,
  type Submission,
  submitRecording,
  submitUpload,
  useSubmissions,
} from '../recorder/submissions';
import { LOCAL_RECORDINGS_KEY, useLocalRecordings } from '../recorder/useLocalRecordings';
import { useMeetings } from '../useMeetings';

import { primaryButton, quietButton } from './buttons';
import { ErrorText } from './ErrorText';

const formatStart = (startedAt: number): string =>
  new Date(startedAt * 1000).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

function Row({
  name,
  submission,
  onSend,
  onDelete,
}: {
  name: ReactNode;
  submission: Submission | undefined;
  onSend: () => void;
  onDelete: () => void;
}) {
  const isSending = submission?.error === null;
  return (
    <li className="flex flex-wrap items-center gap-sm">
      <span className="mr-auto min-w-0 break-words">{name}</span>
      {isSending ? (
        <span className="text-muted-foreground">
          Wird hochgeladen, {Math.round(submission.progress)} %
        </span>
      ) : (
        <>
          <button type="button" className={primaryButton} onClick={onSend}>
            {submission ? 'Nochmal versuchen' : 'Auswerten'}
          </button>
          <Button variant="brand-ghost" className={quietButton} onClick={onDelete}>
            Löschen
          </Button>
        </>
      )}
      {isSending && (
        <div className="basis-full">
          <ProgressBar value={submission.progress} color="var(--primary-600)" />
        </div>
      )}
      {submission?.error && <ErrorText className="basis-full">{submission.error}</ErrorText>}
    </li>
  );
}

/** What is still on this device: uploads on their way and recordings nobody evaluated yet. */
export function PendingRecordings() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const submissions = useSubmissions((store) => store.byId);
  const { data: meetings, isPending } = useMeetings('');
  const known = new Set(meetings?.map(({ recordingId }) => recordingId));
  // Once the server has it, its own row says how it goes.
  const recordings = useLocalRecordings().filter(
    ({ id }) => !isPending && (submissions[id] || !known.has(id))
  );
  const uploads = Object.values(submissions).filter((submission) => submission.file);
  if (recordings.length + uploads.length === 0) return null;

  const ask = (what: string) =>
    confirm({
      title: 'Aufnahme löschen?',
      description: `${what} lässt sich danach nicht wiederherstellen.`,
    });
  const remove = async (recording: LocalRecording) => {
    if (!(await ask(`Die Aufnahme vom ${formatStart(recording.startedAt)}`))) return;
    await discardLocalCopy(recording.source, recording.id).catch(console.error);
    forgetSubmission(recording.id);
    await queryClient.invalidateQueries({ queryKey: LOCAL_RECORDINGS_KEY });
  };

  return (
    <section
      aria-labelledby="pending-recordings"
      className="mb-6 flex flex-col gap-sm rounded-2xl bg-primary-50 p-4 dark:bg-primary-950"
    >
      <h2 id="pending-recordings" className="m-0 text-base font-bold">
        Noch nicht ausgewertet
      </h2>
      {recordings.some(({ source }) => source === 'mac') && (
        <p className="m-0 text-sm">
          Aufnahmen der Mac-App liegen nur auf deinem Mac. Sie werden nach 7 Tagen und beim Abmelden
          gelöscht.
        </p>
      )}
      {recordings.some(({ source }) => source === 'browser') && (
        <p className="m-0 text-sm">
          Aufnahmen in diesem Browser werden nach 7 Tagen und beim Abmelden gelöscht.
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-sm p-0">
        {uploads.map((submission) => (
          <Row
            key={submission.id}
            name={submission.file?.name}
            submission={submission}
            onSend={() => {
              if (submission.file) void submitUpload(queryClient, submission.id, submission.file);
              void navigate(evaluationPath(submission.id));
            }}
            // The file itself stays where the person has it.
            onDelete={() => forgetSubmission(submission.id)}
          />
        ))}
        {recordings.map((recording) => (
          <Row
            key={recording.id}
            name={`${formatStart(recording.startedAt)}, ${formatPosition(recording.seconds)}`}
            submission={submissions[recording.id]}
            onSend={() => {
              void submitRecording(queryClient, recording.id, async () => recording).finally(() =>
                queryClient.invalidateQueries({ queryKey: LOCAL_RECORDINGS_KEY })
              );
              void navigate(evaluationPath(recording.id));
            }}
            onDelete={() => void remove(recording)}
          />
        ))}
      </ul>
    </section>
  );
}
