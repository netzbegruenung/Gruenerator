import { type MeetingListItem } from '@gruenerator/contracts';
import { cn, useAnnouncement, widgetFrame, WidgetNote } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { PiCheckBold, PiCircleNotchBold, PiXBold } from 'react-icons/pi';
import { Link, Navigate, useParams } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';

import { plainButton, primaryButton } from './components/buttons';
import { ErrorText } from './components/ErrorText';
import { UploadDialog } from './components/UploadDialog';
import { reviewPath } from './paths';
import {
  type Submission,
  submitRecording,
  submitUpload,
  useSubmissions,
} from './recorder/submissions';
import { useLocalRecordings } from './recorder/useLocalRecordings';
import { messageOf, useMeetings } from './useMeetings';
import { useTryAgain } from './useTryAgain';

const STEPS = [
  'Aufnahme gespeichert',
  'Transkript schreiben',
  'Stimmen unterscheiden',
  'Titel, Beschlüsse und Aufgaben finden',
];
const SERVER_STEPS = ['transcript', 'voices', 'content'] as const;

type StepState = 'done' | 'running' | 'failed' | 'open';
const STATE_TEXT: Record<StepState, string> = {
  done: 'fertig',
  running: 'läuft',
  failed: 'fehlgeschlagen',
  open: 'offen',
};

function StepIcon({ state }: { state: StepState }) {
  const circle = 'grid size-7 shrink-0 place-items-center rounded-full';
  if (state === 'done') {
    return (
      <span aria-hidden className={cn(circle, 'bg-primary-600 text-white')}>
        <PiCheckBold className="size-4" />
      </span>
    );
  }
  if (state === 'running') {
    return (
      <span aria-hidden className={cn(circle, 'text-primary-600 dark:text-primary-300')}>
        <PiCircleNotchBold className="size-6 animate-spin motion-reduce:animate-none" />
      </span>
    );
  }
  if (state === 'failed') {
    return (
      <span aria-hidden className={cn(circle, 'bg-red-700 text-white dark:bg-red-600')}>
        <PiXBold className="size-4" />
      </span>
    );
  }
  return (
    <span aria-hidden className={circle}>
      <span className="size-2.5 rounded-full bg-grey-300 dark:bg-grey-600" />
    </span>
  );
}

function Evaluation({
  current,
  progress,
  error,
  text,
  children,
}: {
  /** Index in STEPS; past the last one everything is done. */
  current: number;
  /** Percent, while the recording is on its way to the server. */
  progress: number | null;
  error: string | null;
  text: string;
  children: ReactNode;
}) {
  const isDone = current === STEPS.length;
  const title = error
    ? 'Auswertung unterbrochen'
    : isDone
      ? 'Auswertung ist fertig'
      : 'Auswertung läuft';
  useAnnouncement(error ? '' : isDone ? title : `${STEPS[current]}: läuft`);
  const stateOf = (index: number): StepState =>
    index < current ? 'done' : index > current ? 'open' : error ? 'failed' : 'running';
  return (
    <div className="page-surface flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-16">
      <div className="flex w-full max-w-[560px] flex-col gap-6">
        <div>
          <h1 className="m-0 text-[40px] leading-tight font-bold max-md:text-[30px]">{title}</h1>
          <p className="m-0 mt-2 text-lg text-muted-foreground">{text}</p>
        </div>
        <ol className={cn('m-0 flex list-none flex-col px-6 py-2', widgetFrame)}>
          {STEPS.map((step, index) => {
            const state = stateOf(index);
            return (
              <li
                key={step}
                className={cn(
                  'flex min-h-14 items-center gap-4 text-base',
                  index > 0 &&
                    'border-0 border-t border-solid border-grey-100 dark:border-grey-800',
                  state === 'open' && 'text-muted-foreground',
                  state === 'running' && 'font-bold'
                )}
              >
                <StepIcon state={state} />
                <span className="min-w-0 flex-1">
                  {index === 0 && state !== 'done' ? 'Aufnahme speichern' : step}
                </span>
                {state === 'running' && progress !== null && (
                  <span className="tabular-nums">{Math.round(progress)} %</span>
                )}
                <span className="sr-only">{STATE_TEXT[state]}</span>
              </li>
            );
          })}
        </ol>
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex flex-wrap gap-2 max-md:flex-col">
          {children}
          <Link to="/meetings" className={cn(plainButton, 'no-underline')}>
            Zu allen Meetings
          </Link>
        </div>
      </div>
    </div>
  );
}

/** On its way to the server, or stuck there. */
function Sending({ submission }: { submission: Submission }) {
  const queryClient = useQueryClient();
  const copy = useLocalRecordings().find(({ id }) => id === submission.id);
  const { id, file, progress, error } = submission;
  return (
    <Evaluation
      current={0}
      progress={progress}
      error={error}
      text={
        error
          ? 'Die Aufnahme liegt noch auf diesem Gerät.'
          : 'Lass die Seite offen, bis die Aufnahme gespeichert ist.'
      }
    >
      {error && (file || copy) && (
        <button
          type="button"
          className={primaryButton}
          onClick={() => {
            if (file) void submitUpload(queryClient, id, file);
            else if (copy) void submitRecording(queryClient, id, async () => copy);
          }}
        >
          Nochmal versuchen
        </button>
      )}
    </Evaluation>
  );
}

function Failed({ meeting }: { meeting: MeetingListItem }) {
  const [upload, setUpload] = useState<string | null>(null);
  const { tryAgain, isBusy } = useTryAgain(meeting, setUpload);
  return (
    <>
      <Evaluation
        current={meeting.errorStep === 'analysis' ? 3 : 1}
        progress={null}
        error={meeting.error}
        text="Du kannst die Auswertung noch einmal starten."
      >
        <button type="button" className={primaryButton} disabled={isBusy} onClick={tryAgain}>
          Nochmal versuchen
        </button>
      </Evaluation>
      {upload && <UploadDialog recordingId={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

function EvaluationPage() {
  const { recordingId = '' } = useParams();
  const submission = useSubmissions(({ byId }) => byId[recordingId]);
  const { data: meetings, isPending, isFetching, error } = useMeetings('');
  if (submission) return <Sending submission={submission} />;
  const meeting = meetings?.find((candidate) => candidate.recordingId === recordingId);
  // A list from before the upload does not know the recording yet: only a fresh one can say so.
  if (isPending || error || (!meeting && isFetching)) {
    return (
      <div className="page-surface grid min-h-dvh place-content-center bg-background p-6 text-center">
        <WidgetNote>{error ? messageOf(error) : 'Auswertung wird geladen …'}</WidgetNote>
      </div>
    );
  }
  if (!meeting) return <Navigate to="/meetings" replace />;
  if (meeting.status === 'failed') return <Failed meeting={meeting} />;
  const isDone = meeting.status === 'ready';
  return (
    <Evaluation
      current={isDone ? STEPS.length : 1 + SERVER_STEPS.indexOf(meeting.step ?? 'transcript')}
      progress={null}
      error={null}
      text={
        isDone
          ? 'Schau kurz drüber, bevor du sie übernimmst.'
          : 'Du kannst die Seite schließen. Du bekommst Bescheid, wenn alles fertig ist.'
      }
    >
      {isDone && (
        <Link to={reviewPath(meeting)} className={cn(primaryButton, 'no-underline')}>
          Auswertung ansehen
        </Link>
      )}
    </Evaluation>
  );
}

export default withAuthRequired(EvaluationPage, { title: 'Auswertung' });
