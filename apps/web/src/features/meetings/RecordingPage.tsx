import { cn, ConfirmDialogProvider, useAnnouncement, useConfirm } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { PiPauseFill, PiPlayFill } from 'react-icons/pi';
import { Navigate } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import { meetingError } from '../desktop/meetingBridge';
import { useMeetingStore } from '../desktop/stores/meetingStore';

import { plainButton, primaryButton } from './components/buttons';
import { ErrorText } from './components/ErrorText';
import { Waveform } from './components/Waveform';
import { formatPosition } from './formatMeeting';
import { evaluationPath } from './paths';
import { useSubmissions } from './recorder/submissions';
import { LOCAL_RECORDINGS_KEY, useMacRecorder } from './recorder/useLocalRecordings';
import { useRunningRecording, type RunningRecording } from './recorder/useRunningRecording';

/** As often as the bars move. */
const MAC_POLL_MS = 120;

/** Asks the Mac app how the recording goes. False until it has answered once. */
function useMacStatus(): boolean {
  const hasMacRecorder = useMacRecorder();
  const sync = useMeetingStore((store) => store.sync);
  const [hasAnswered, setHasAnswered] = useState(false);
  useEffect(() => {
    if (!hasMacRecorder) return;
    const ask = () =>
      void sync()
        .catch(console.error)
        .finally(() => setHasAnswered(true));
    ask();
    const timer = setInterval(ask, MAC_POLL_MS);
    return () => clearInterval(timer);
  }, [hasMacRecorder, sync]);
  return hasMacRecorder === false || hasAnswered;
}

function Recorder({ recording }: { recording: RunningRecording }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [isWorking, setIsWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { isPaused, isInterrupted, seconds, readLevel, pause, finish, discard } = recording;
  const label = isPaused ? 'Pausiert' : isInterrupted ? 'Aufnahme unterbrochen' : 'Aufnahme läuft';
  useAnnouncement(label);

  const run = async (action: () => Promise<void>) => {
    setProblem(null);
    setIsWorking(true);
    try {
      await action();
    } catch (error) {
      setProblem(meetingError(error));
    } finally {
      setIsWorking(false);
    }
  };
  const askToDiscard = async () => {
    if (!isPaused) await pause(true);
    const isConfirmed = await confirm({
      title: 'Aufnahme verwerfen?',
      description: 'Die Aufnahme wird gelöscht. Das lässt sich nicht rückgängig machen.',
      confirmLabel: 'Verwerfen',
      cancelLabel: 'Weiter aufnehmen',
    });
    if (isConfirmed) {
      await discard();
      await queryClient.invalidateQueries({ queryKey: LOCAL_RECORDINGS_KEY });
    } else {
      await pause(false);
    }
  };

  return (
    <div className="page-surface flex min-h-dvh flex-col items-center justify-center gap-8 bg-background px-4 py-10 text-center max-md:pt-16 max-md:pb-6">
      <div className="flex w-full flex-col items-center gap-8 max-md:flex-1 max-md:justify-center">
        <div>
          <h1 className="m-0 flex items-center justify-center gap-2.5 font-body text-lg font-bold tracking-normal">
            <span
              aria-hidden
              className={cn(
                'size-3 rounded-full',
                isPaused || isInterrupted
                  ? 'bg-grey-400'
                  : 'animate-pulse bg-red-600 motion-reduce:animate-none dark:bg-red-500'
              )}
            />
            {label}
          </h1>
          <p
            role="timer"
            className="m-0 mt-3 font-[Raleway] text-[clamp(56px,20vw,80px)] leading-none font-bold tabular-nums md:text-[104px]"
          >
            {formatPosition(seconds)}
          </p>
        </div>
        <Waveform readLevel={readLevel} isPaused={isPaused || isInterrupted} />
        {isInterrupted && (
          <p className="m-0 max-w-[480px]">
            Dein Mikrofon liefert keinen Ton, deshalb wird gerade nichts aufgenommen. Sobald ein
            Mikrofon da ist, geht es von selbst weiter.
          </p>
        )}
        {recording.isMicSilent && (
          <p className="m-0 max-w-[480px]">
            Von deinem Mikrofon kommt kein Ton an. Ist es stummgeschaltet? Prüf sonst, ob das
            richtige ausgewählt ist: Systemeinstellungen → Ton → Eingabe.
          </p>
        )}
        {recording.isSystemSilent && (
          <p className="m-0 max-w-[480px]">
            Von anderen Programmen kommt kein Ton an. Im Online-Meeting? Dann erlaube dem Grünerator
            den Systemton: Systemeinstellungen → Datenschutz & Sicherheit → Bildschirm- &
            Systemaudioaufnahme.
          </p>
        )}
        {problem && <ErrorText>{problem}</ErrorText>}
      </div>

      <div className="flex items-center gap-4 max-md:w-full">
        <button
          type="button"
          aria-label={isPaused ? 'Fortsetzen' : 'Pause'}
          title={isPaused ? 'Fortsetzen' : 'Pause'}
          disabled={isWorking}
          onClick={() => void run(() => pause(!isPaused))}
          className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full border border-solid border-grey-300 bg-background p-0 text-foreground hover:bg-hover-alt max-md:size-[60px] dark:border-grey-600"
        >
          {isPaused ? (
            <PiPlayFill aria-hidden className="size-6" />
          ) : (
            <PiPauseFill aria-hidden className="size-6" />
          )}
        </button>
        <button
          type="button"
          className={cn(primaryButton, 'min-h-14 px-10 max-md:min-h-[60px] max-md:flex-1')}
          disabled={isWorking}
          onClick={() => void run(finish)}
        >
          Beenden
        </button>
      </div>
      <p className="m-0 max-w-[480px] text-muted-foreground">
        Titel, Transkript und Auswertung entstehen, sobald du beendest.
      </p>
      <button
        type="button"
        className={cn(plainButton, 'text-foreground max-md:absolute max-md:top-2 max-md:right-2')}
        disabled={isWorking}
        onClick={() => void run(askToDiscard)}
      >
        Verwerfen
      </button>
    </div>
  );
}

/** The running recording and nothing else. Leaving it stops nothing: a pill leads back. */
function RecordingPage() {
  const isKnown = useMacStatus();
  const recording = useRunningRecording();
  const isHandedOver = useMeetingStore((store) => store.finishedId !== null);
  const [lastId, setLastId] = useState<string | null>(null);
  if (recording && recording.id !== lastId) setLastId(recording.id);
  const isSending = useSubmissions(({ byId }) => !!lastId && !!byId[lastId]);
  // Kept: a short upload can be over before the router has left this page.
  const [sentId, setSentId] = useState<string | null>(null);
  if (isSending && sentId !== lastId) setSentId(lastId);

  if (recording) return <Recorder recording={recording} />;
  // `MeetingIndicator` is about to send it off.
  if (!isKnown || isHandedOver) return null;
  return (
    <Navigate to={sentId && sentId === lastId ? evaluationPath(sentId) : '/meetings'} replace />
  );
}

function RecordingRoute() {
  return (
    <ConfirmDialogProvider>
      <RecordingPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(RecordingRoute, { title: 'Meeting aufnehmen' });
