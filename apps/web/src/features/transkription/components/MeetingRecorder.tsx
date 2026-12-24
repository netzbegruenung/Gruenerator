import { MAX_PROTOKOLL_NOTES_CHARS } from '@gruenerator/contracts';
import {
  Button,
  Checkbox,
  ConfirmDialogProvider,
  Switch,
  Textarea,
  useAnnouncement,
  useConfirm,
} from '@gruenerator/ui';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { PiCopy, PiPause, PiPlay, PiRecord, PiStop } from 'react-icons/pi';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { meetingBridge, meetingError, type UnfinishedMeeting } from '../../desktop/meetingBridge';
import { useMeetingNotesStore } from '../../desktop/stores/meetingNotesStore';
import { useMeetingSettingsStore } from '../../desktop/stores/meetingSettingsStore';
import { useMeetingStore } from '../../desktop/stores/meetingStore';
import { formatElapsed } from '../hooks/useElapsedTime';

const POLL_MS = 500;
const MIN_SECONDS = 2;
const SILENCE_HINT_SECONDS = 20;
const NOTICE =
  'Hinweis: Ich nehme dieses Gespräch mit dem Grünerator auf, um daraus ein Protokoll zu erstellen. Die Tonaufnahme wird danach gelöscht. Bitte sagt Bescheid, wenn ihr nicht einverstanden seid.';

export type MeetingResult = 'done' | 'empty' | 'failed';

interface MeetingRecorderProps {
  /** Whether the page can evaluate a recording right now. It waits here until then. */
  isReady: boolean;
  /** Evaluates a recording. Only after `done` it is deleted from this computer. */
  onRecording: (file: File, notes: string) => Promise<MeetingResult>;
}

/** Notes go with their recording. */
async function discard(id: string): Promise<void> {
  await meetingBridge.discard(id);
  useMeetingNotesStore.getState().remove(id);
}

const formatStart = (startedAt: number): string =>
  new Date(startedAt * 1000).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** `:` and `/` are no characters for a file name. */
function fileName(startedAt: number): string {
  const at = new Date(startedAt * 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return `Meeting ${day} ${two(at.getHours())}.${two(at.getMinutes())}.m4a`;
}

function Level({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-sm text-sm">
      <span className="w-24 shrink-0">{label}</span>
      <div
        role="meter"
        aria-label={`Pegel ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        className="h-2 flex-1 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-700"
      >
        {/* The root brings quiet speech, around 0.05, into the visible range. */}
        <div
          className="h-full rounded-full bg-primary-600 transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${Math.sqrt(value) * 100}%` }}
        />
      </div>
    </div>
  );
}

function Recorder({ isReady, onRecording }: MeetingRecorderProps) {
  const canStart = useCanSeeAdminTools();
  const confirm = useConfirm();
  const consentId = useId();
  const headingId = useId();
  const notesId = useId();
  const notesHintId = useId();
  const shortcutId = useId();
  const consentRef = useRef<HTMLButtonElement>(null);
  const callsId = useId();
  const { isShortcutOn, setShortcutOn, asksInCalls, setAsksInCalls } = useMeetingSettingsStore();
  const [isSupported, setIsSupported] = useState(false);
  const [hasConsent, setHasConsent] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [unfinished, setUnfinished] = useState<UnfinishedMeeting[]>([]);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const {
    phase,
    id,
    seconds,
    micLevel,
    systemLevel,
    systemHeardAt,
    error,
    interrupted,
    finishedId,
    evaluatingId,
    isRequested,
    shortcutError,
  } = useMeetingStore();
  const { sync, start, pause, stop, takeFinished } = useMeetingStore.getState();
  const notes = useMeetingNotesStore((store) => (id && store.notes[id]?.text) || '');
  const writeNotes = useMeetingNotesStore((store) => store.write);
  const isIdle = phase === 'idle';
  const isSystemSilent = seconds - systemHeardAt >= SILENCE_HINT_SECONDS;

  useEffect(() => {
    void meetingBridge.isSupported().then((supported) => {
      if (supported) void sync().catch(console.error);
      setIsSupported(supported);
    });
  }, [sync]);

  useEffect(() => {
    if (!isSupported || isIdle) return;
    const timer = setInterval(() => void sync().catch(console.error), POLL_MS);
    return () => clearInterval(timer);
  }, [isSupported, isIdle, sync]);

  const refresh = useCallback(async () => {
    const recordings = await meetingBridge.unfinished().catch(() => []);
    setUnfinished(recordings);
    return recordings;
  }, []);

  // Everything that can fail with a sentence for the person goes through here.
  const attempt = useCallback(async (action: () => Promise<void>) => {
    setMessage(null);
    try {
      await action();
    } catch (reason) {
      setMessage(meetingError(reason));
    }
  }, []);

  const run = async (action: () => Promise<void>) => {
    setIsWorking(true);
    await attempt(action);
    setIsWorking(false);
  };

  const evaluate = useCallback(
    async (recording: UnfinishedMeeting) => {
      if (useMeetingStore.getState().evaluatingId) return;
      useMeetingStore.setState({ evaluatingId: recording.id });
      setFailedId(null);
      // Not `run`: the next meeting can start and stop meanwhile.
      await attempt(async () => {
        if (recording.seconds < MIN_SECONDS) {
          await discard(recording.id);
          setMessage('Die Aufnahme ist zu kurz.');
          return;
        }
        const audio = await meetingBridge.read(recording.id);
        const file = new File([audio], fileName(recording.startedAt), { type: 'audio/x-m4a' });
        const result = await onRecording(
          file,
          useMeetingNotesStore.getState().notes[recording.id]?.text ?? ''
        );
        if (result === 'done') await discard(recording.id);
        else setFailedId(recording.id);
        if (result === 'empty') setMessage('In der Aufnahme wurde keine Sprache erkannt.');
      });
      // Whoever shows the recorder by now reads the list again.
      useMeetingStore.setState({ evaluatingId: null });
    },
    [onRecording, attempt]
  );

  useEffect(() => {
    if (!isSupported || !isIdle || !isReady) return;
    const id = finishedId && !evaluatingId ? takeFinished() : null;
    void refresh().then((recordings) => {
      const recording = recordings.find((candidate) => candidate.id === id);
      if (recording) void evaluate(recording);
    });
  }, [isSupported, isIdle, isReady, finishedId, evaluatingId, takeFinished, refresh, evaluate]);

  const isStartVisible = isSupported && isIdle && canStart;
  useEffect(() => {
    if (!isRequested || !isStartVisible) return;
    consentRef.current?.focus();
    useMeetingStore.setState({ isRequested: false });
  }, [isRequested, isStartVisible]);

  const phaseLabel =
    phase === 'paused' ? 'Pausiert' : interrupted ? 'Aufnahme unterbrochen' : 'Aufnahme läuft';
  useAnnouncement(isIdle ? '' : phaseLabel);
  useAnnouncement(message ?? error ?? '', 'assertive');
  const waitingHint =
    isIdle && !isReady && finishedId
      ? 'Die Aufnahme ist gespeichert. Sie wird ausgewertet, sobald du „Neue Transkription“ wählst.'
      : '';
  useAnnouncement(waitingHint);

  // A running recording can always be seen and stopped, whoever is signed in by now.
  if (!isSupported || (isIdle && !isStartVisible)) return null;

  const handleStart = () =>
    run(async () => {
      setHasConsent(false);
      await start();
    });

  const handleDelete = async (recording: UnfinishedMeeting) => {
    const confirmed = await confirm({
      title: 'Aufnahme löschen?',
      description: `Die Aufnahme vom ${formatStart(recording.startedAt)} lässt sich danach nicht wiederherstellen.`,
    });
    if (!confirmed) return;
    await run(() => discard(recording.id));
    await refresh();
  };

  const copyNotice = async () => {
    await navigator.clipboard.writeText(NOTICE);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <section
      aria-labelledby={headingId}
      className="relative mt-lg flex flex-col gap-md rounded-lg border border-grey-300 bg-background-pure p-md dark:border-grey-600"
    >
      <h2 id={headingId} className="m-0 text-base font-medium">
        Meeting-Aufnahme
      </h2>

      {isIdle ? (
        <>
          <p className="m-0 text-sm">
            Nimmt dein Mikrofon und den Ton deines Macs auf. Danach entsteht das Transkript, und die
            Aufnahme wird gelöscht.
          </p>
          <div className="flex items-start gap-sm text-sm">
            <Checkbox
              ref={consentRef}
              id={consentId}
              className="mt-0.5"
              checked={hasConsent}
              onCheckedChange={(checked) => setHasConsent(checked === true)}
            />
            <label htmlFor={consentId}>
              Alle Beteiligten wissen von der Aufnahme und sind einverstanden.
            </label>
          </div>
          <div className="flex flex-wrap gap-sm">
            <Button disabled={!hasConsent || isWorking} onClick={() => void handleStart()}>
              <PiRecord aria-hidden />
              Meeting aufnehmen
            </Button>
            <Button variant="outline" onClick={() => void copyNotice().catch(console.error)}>
              <PiCopy aria-hidden />
              {isCopied ? 'Kopiert!' : 'Hinweis für den Chat kopieren'}
            </Button>
          </div>
          <div className="flex items-center gap-sm text-sm">
            <Switch id={shortcutId} checked={isShortcutOn} onCheckedChange={setShortcutOn} />
            <label htmlFor={shortcutId}>Tastenkürzel ⌃⌥⌘M zum Öffnen und Stoppen</label>
          </div>
          {shortcutError && <p className="m-0 text-sm">{shortcutError}</p>}
          <div className="flex items-center gap-sm text-sm">
            <Switch id={callsId} checked={asksInCalls} onCheckedChange={setAsksInCalls} />
            <label htmlFor={callsId}>Bei Gesprächen fragen, ob ich aufnehmen will</label>
          </div>
        </>
      ) : (
        <>
          <p className="m-0 text-sm">
            <strong className="font-medium">{phaseLabel}</strong>{' '}
            <span className="tabular-nums">{formatElapsed(seconds)}</span>
          </p>
          {interrupted && (
            <p className="m-0 text-sm">
              Dein Mikrofon liefert keinen Ton, deshalb wird gerade nichts aufgenommen. Sobald ein
              Mikrofon da ist, geht es von selbst weiter.
            </p>
          )}
          <Level label="Mikrofon" value={micLevel} />
          <Level label="Systemton" value={systemLevel} />
          {isSystemSilent && phase === 'recording' && (
            <p className="m-0 text-sm">
              Von anderen Programmen kommt kein Ton an. Im Online-Meeting? Dann erlaube dem
              Grünerator den Systemton: Systemeinstellungen → Datenschutz & Sicherheit → Bildschirm-
              & Systemaudioaufnahme.
            </p>
          )}
          {id && canStart && (
            <div className="flex flex-col gap-xs text-sm">
              <label htmlFor={notesId}>Deine Stichworte</label>
              <Textarea
                id={notesId}
                aria-describedby={notesHintId}
                maxLength={MAX_PROTOKOLL_NOTES_CHARS}
                value={notes}
                onChange={(event) => writeNotes(id, event.target.value)}
              />
              <p id={notesHintId} className="m-0">
                Sie zeigen dem Protokoll, was dir wichtig war.
              </p>
            </div>
          )}
          <p className="m-0 text-sm">Das Transkript entsteht nach dem Stopp.</p>
          <div className="flex flex-wrap gap-sm">
            <Button disabled={isWorking} onClick={() => void run(stop)}>
              <PiStop aria-hidden />
              Stoppen
            </Button>
            <Button
              variant="outline"
              disabled={isWorking}
              onClick={() => void run(() => pause(phase === 'recording'))}
            >
              {phase === 'paused' ? <PiPlay aria-hidden /> : <PiPause aria-hidden />}
              {phase === 'paused' ? 'Fortsetzen' : 'Pause'}
            </Button>
          </div>
        </>
      )}

      {(message ?? error) && (
        <p className="m-0 text-sm text-red-700 dark:text-red-400">{message ?? error}</p>
      )}

      {waitingHint && <p className="m-0 text-sm">{waitingHint}</p>}

      {isIdle && isReady && unfinished.length > 0 && (
        <div className="flex flex-col gap-sm border-t border-grey-200 pt-md dark:border-grey-700">
          <h3 className="m-0 text-sm font-medium">Noch nicht ausgewertet</h3>
          <p className="m-0 text-sm">
            Diese Aufnahmen liegen nur auf deinem Mac. Sie werden nach 7 Tagen oder beim Abmelden
            gelöscht.
          </p>
          <ul className="m-0 flex list-none flex-col gap-sm p-0">
            {unfinished.map((recording) => (
              <li key={recording.id} className="flex flex-wrap items-center gap-sm text-sm">
                <span className="mr-auto">
                  {formatStart(recording.startedAt)}, {formatElapsed(recording.seconds)}
                </span>
                <Button
                  size="sm"
                  disabled={isWorking || !!evaluatingId}
                  onClick={() => void evaluate(recording)}
                >
                  {recording.id === evaluatingId
                    ? 'Wird ausgewertet …'
                    : recording.id === failedId
                      ? 'Erneut versuchen'
                      : 'Auswerten'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isWorking || recording.id === evaluatingId}
                  onClick={() => void handleDelete(recording)}
                >
                  Löschen
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Records a meeting in the Mac app. Shows nothing where that is not possible. */
export default function MeetingRecorder(props: MeetingRecorderProps) {
  return (
    <ConfirmDialogProvider>
      <Recorder {...props} />
    </ConfirmDialogProvider>
  );
}
