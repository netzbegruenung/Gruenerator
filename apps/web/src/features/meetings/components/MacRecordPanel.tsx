import { MAX_PROTOKOLL_NOTES_CHARS } from '@gruenerator/contracts';
import { Switch, Textarea } from '@gruenerator/ui';
import { useEffect, useId, useState, type Ref } from 'react';
import { PiCopy, PiPause, PiPlay } from 'react-icons/pi';

import { meetingError } from '../../desktop/meetingBridge';
import { useMeetingNotesStore } from '../../desktop/stores/meetingNotesStore';
import { useMeetingSettingsStore } from '../../desktop/stores/meetingSettingsStore';
import { useMeetingStore } from '../../desktop/stores/meetingStore';

import { plainButton, primaryButton } from './buttons';
import { Consent } from './Consent';
import { ErrorText } from './ErrorText';
import { RecordingClock } from './RecordingClock';

const POLL_MS = 500;
const SILENCE_HINT_SECONDS = 20;
const NOTICE =
  'Hinweis: Ich nehme dieses Gespräch mit dem Grünerator auf, um daraus ein Protokoll zu erstellen. Die Tonaufnahme wird danach gelöscht. Bitte sagt Bescheid, wenn ihr nicht einverstanden seid.';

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

/** Before the start: consent, the notice for the others, and the two settings. */
function Ready({
  consentRef,
  onStart,
  isWorking,
  onClose,
}: {
  consentRef: Ref<HTMLButtonElement>;
  onStart: () => void;
  isWorking: boolean;
  onClose: () => void;
}) {
  const shortcutId = useId();
  const callsId = useId();
  const [hasConsent, setHasConsent] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const shortcutError = useMeetingStore((store) => store.shortcutError);
  const { isShortcutOn, setShortcutOn, asksInCalls, setAsksInCalls } = useMeetingSettingsStore();

  const copyNotice = async () => {
    await navigator.clipboard.writeText(NOTICE);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <>
      <p className="m-0">Aufgenommen werden dein Mikrofon und der Ton deines Macs.</p>
      <Consent ref={consentRef} checked={hasConsent} onChange={setHasConsent} />
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className={primaryButton}
          disabled={!hasConsent || isWorking}
          onClick={onStart}
        >
          Starten
        </button>
        <button type="button" className={plainButton} onClick={onClose}>
          Abbrechen
        </button>
      </div>
      <div className="flex flex-col gap-sm border-t border-grey-200 pt-md text-sm dark:border-grey-700">
        <button
          type="button"
          onClick={() => void copyNotice().catch(console.error)}
          className="flex min-h-11 cursor-pointer items-center gap-2 self-start border-none bg-transparent p-0 font-[inherit] text-foreground hover:underline"
        >
          <PiCopy aria-hidden />
          {isCopied ? 'Kopiert!' : 'Hinweis für den Chat kopieren'}
        </button>
        <div className="flex items-center gap-sm">
          <Switch id={shortcutId} checked={isShortcutOn} onCheckedChange={setShortcutOn} />
          <label htmlFor={shortcutId}>Tastenkürzel ⌃⌥⌘M zum Öffnen und Stoppen</label>
        </div>
        {shortcutError && <p className="m-0">{shortcutError}</p>}
        <div className="flex items-center gap-sm">
          <Switch id={callsId} checked={asksInCalls} onCheckedChange={setAsksInCalls} />
          <label htmlFor={callsId}>Bei Gesprächen fragen, ob ich aufnehmen will</label>
        </div>
      </div>
    </>
  );
}

/**
 * The recorder of the Mac app. Rust owns the recording, this only shows it;
 * `MeetingIndicator` sends it off once it has ended.
 */
export function MacRecordPanel({
  consentRef,
  onClose,
}: {
  consentRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}) {
  const notesId = useId();
  const notesHintId = useId();
  const [isWorking, setIsWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { phase, id, seconds, micLevel, systemLevel, systemHeardAt, error, interrupted } =
    useMeetingStore();
  const { sync, start, pause, stop } = useMeetingStore.getState();
  const notes = useMeetingNotesStore((store) => (id && store.notes[id]?.text) || '');
  const writeNotes = useMeetingNotesStore((store) => store.write);
  const isIdle = phase === 'idle';

  useEffect(() => {
    if (isIdle) return;
    const timer = setInterval(() => void sync().catch(console.error), POLL_MS);
    return () => clearInterval(timer);
  }, [isIdle, sync]);

  const run = async (action: () => Promise<void>) => {
    setMessage(null);
    setIsWorking(true);
    try {
      await action();
    } catch (reason) {
      setMessage(meetingError(reason));
    } finally {
      setIsWorking(false);
    }
  };

  const problem = message ?? error;
  const alert = problem && <ErrorText>{problem}</ErrorText>;

  if (isIdle) {
    return (
      <>
        {alert}
        <Ready
          consentRef={consentRef}
          isWorking={isWorking}
          onStart={() => void run(start)}
          onClose={onClose}
        />
      </>
    );
  }

  const isRecording = phase === 'recording';
  return (
    <>
      <RecordingClock
        label={!isRecording ? 'Pausiert' : interrupted ? 'Aufnahme unterbrochen' : 'Aufnahme läuft'}
        seconds={seconds}
        isLive={isRecording && !interrupted}
      />
      {interrupted && (
        <p className="m-0 text-sm">
          Dein Mikrofon liefert keinen Ton, deshalb wird gerade nichts aufgenommen. Sobald ein
          Mikrofon da ist, geht es von selbst weiter.
        </p>
      )}
      <Level label="Mikrofon" value={micLevel} />
      <Level label="Systemton" value={systemLevel} />
      {isRecording && seconds - systemHeardAt >= SILENCE_HINT_SECONDS && (
        <p className="m-0 text-sm">
          Von anderen Programmen kommt kein Ton an. Im Online-Meeting? Dann erlaube dem Grünerator
          den Systemton: Systemeinstellungen → Datenschutz & Sicherheit → Bildschirm- &
          Systemaudioaufnahme.
        </p>
      )}
      {id && (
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
            Nur du siehst sie. Sie zeigen deinem Protokoll, was dir wichtig war.
          </p>
        </div>
      )}
      {alert}
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className={primaryButton}
          disabled={isWorking}
          onClick={() => void run(stop)}
        >
          Beenden
        </button>
        <button
          type="button"
          className={plainButton}
          disabled={isWorking}
          onClick={() => void run(() => pause(isRecording))}
        >
          {isRecording ? <PiPause aria-hidden /> : <PiPlay aria-hidden />}
          {isRecording ? 'Pause' : 'Fortsetzen'}
        </button>
      </div>
    </>
  );
}
