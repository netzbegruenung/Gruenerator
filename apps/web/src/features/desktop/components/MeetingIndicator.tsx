import { Button, toast, useAnnouncement } from '@gruenerator/ui';
import { useEffect, useRef, useState } from 'react';
import { PiRecordFill } from 'react-icons/pi';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { useAuthStore } from '../../../stores/authStore';
import { formatElapsed } from '../../transkription/hooks/useElapsedTime';
import { meetingBridge, meetingError } from '../meetingBridge';
import { useMeetingSettingsStore } from '../stores/meetingSettingsStore';
import { useMeetingStore } from '../stores/meetingStore';

/** Not `/transkription`: that redirect remounts the page and drops what is unsaved on it. */
const RECORDER_PATH = '/vertonen?modus=audio-zu-text';

/** Where `MeetingRecorder` shows the recording itself. Signed out, that page asks to sign in. */
function useIsRecorderOpen(): boolean {
  const isSignedIn = useAuthStore((store) => !!store.user);
  const { pathname, search } = useLocation();
  return (
    isSignedIn &&
    pathname === '/vertonen' &&
    new URLSearchParams(search).get('modus') === 'audio-zu-text'
  );
}

/** What this computer and this person may do. */
function useMeetingAccess() {
  const isAdmin = useCanSeeAdminTools();
  const [isSupported, setIsSupported] = useState(false);
  useEffect(() => void meetingBridge.isSupported().then(setIsSupported), []);
  return { isSupported, canRecord: isSupported && isAdmin };
}

type MeetingAccess = ReturnType<typeof useMeetingAccess>;

// Both hooks also switch off explicitly: the native side outlives a page reload.

/** Registers ⌃⌥⌘M for as long as the person may record, or somebody has to be able to stop. */
function useMeetingShortcut({ isSupported, canRecord }: MeetingAccess) {
  const isRunning = useMeetingStore((store) => store.phase !== 'idle');
  const isOn =
    useMeetingSettingsStore((settings) => settings.isShortcutOn) && (canRecord || isRunning);
  useEffect(() => {
    if (!isSupported) return;
    meetingBridge.setShortcut(isOn).then(
      () => useMeetingStore.setState({ shortcutError: null }),
      (error: unknown) => useMeetingStore.setState({ shortcutError: meetingError(error) })
    );
  }, [isSupported, isOn]);
}

/** Watches for calls in other programs. True while the question to record one is open. */
function useCallQuestion({ isSupported, canRecord }: MeetingAccess): [boolean, () => void] {
  const isOn = useMeetingSettingsStore((settings) => settings.asksInCalls) && canRecord;
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    if (isSupported) void meetingBridge.watchCalls(isOn).catch(console.error);
  }, [isSupported, isOn]);
  useEffect(() => {
    // A call that is already being recorded needs no question, also not after the stop.
    const listening = meetingBridge.onCall((isActive) =>
      setIsAsking(isActive && useMeetingStore.getState().phase === 'idle')
    );
    const unsubscribe = useMeetingStore.subscribe(({ phase }) => {
      if (phase !== 'idle') setIsAsking(false);
    });
    return () => {
      unsubscribe();
      void listening.then((stopListening) => stopListening());
    };
  }, []);
  return [isAsking && isOn, () => setIsAsking(false)];
}

/** Opens the recorder when the shortcut asks for it, or when it has a recording to evaluate. */
function useOpenRecorder(isRecorderOpen: boolean) {
  const navigate = useNavigate();
  const isOpen = useRef(isRecorderOpen);
  useEffect(() => {
    isOpen.current = isRecorderOpen;
  }, [isRecorderOpen]);

  useEffect(() => {
    const open = () => {
      if (!isOpen.current) void navigate(RECORDER_PATH);
    };
    const listening = meetingBridge.onOpen(() => {
      useMeetingStore.setState({ isRequested: true });
      open();
    });
    const unsubscribe = useMeetingStore.subscribe(({ finishedId, phase, error }, previous) => {
      if (error && phase === 'idle' && previous.phase !== 'idle') {
        toast.error('Die Meeting-Aufnahme wurde beendet.', {
          description: error,
          duration: Infinity,
        });
      }
      if (finishedId && finishedId !== previous.finishedId) open();
    });
    return () => {
      unsubscribe();
      void listening.then((stopListening) => stopListening());
    };
  }, [navigate]);
}

/** Keeps a running meeting recording in sight on every other page. Mounted once, in the desktop app. */
export default function MeetingIndicator() {
  const navigate = useNavigate();
  const isRecorderOpen = useIsRecorderOpen();
  const setAsksInCalls = useMeetingSettingsStore((settings) => settings.setAsksInCalls);
  const { phase, seconds, interrupted, sync, stop } = useMeetingStore();
  const isVisible = phase !== 'idle' && !isRecorderOpen;
  const access = useMeetingAccess();
  useMeetingShortcut(access);
  const [isAsking, closeQuestion] = useCallQuestion(access);
  useOpenRecorder(isRecorderOpen);

  useEffect(() => {
    // Installed apps from before the feature reject the command.
    const update = () => void sync().catch(() => {});
    update();
    const listening = meetingBridge.onChanged(update);
    return () => void listening.then((stopListening) => stopListening());
  }, [sync]);

  useEffect(() => {
    if (!isVisible) return;
    const timer = setInterval(() => void sync().catch(() => {}), 1000);
    return () => clearInterval(timer);
  }, [isVisible, sync]);

  useAnnouncement(isAsking && phase === 'idle' ? 'Du bist in einem Gespräch. Aufnehmen?' : '');

  if (isAsking && phase === 'idle') {
    return (
      <section
        aria-label="Gespräch erkannt"
        className="fixed top-12 right-4 z-[9998] flex max-w-sm flex-col gap-sm rounded-lg border border-grey-300 bg-background p-md text-sm text-foreground shadow-lg dark:border-grey-600"
      >
        <p className="m-0">Du bist in einem Gespräch. Aufnehmen?</p>
        <div className="flex flex-wrap gap-xs">
          <Button
            size="sm"
            onClick={() => {
              closeQuestion();
              // Starts nothing: first everybody has to agree.
              useMeetingStore.setState({ isRequested: true });
              void navigate(RECORDER_PATH);
            }}
          >
            Aufnehmen
          </Button>
          <Button size="sm" variant="outline" onClick={closeQuestion}>
            Nicht jetzt
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              closeQuestion();
              setAsksInCalls(false);
            }}
          >
            Nicht mehr fragen
          </Button>
        </div>
      </section>
    );
  }

  if (!isVisible) return null;
  return (
    <div className="fixed top-12 right-4 z-[9998] flex items-center gap-sm rounded-full border border-grey-300 bg-background py-xs pr-xs pl-md text-sm text-foreground shadow-lg dark:border-grey-600">
      <Link
        to={RECORDER_PATH}
        className="flex items-center gap-xs text-foreground no-underline hover:underline"
      >
        <PiRecordFill aria-hidden className="text-red-600 dark:text-red-400" />
        {phase === 'paused'
          ? 'Aufnahme pausiert'
          : interrupted
            ? 'Aufnahme unterbrochen'
            : 'Aufnahme läuft'}{' '}
        <span className="tabular-nums">{formatElapsed(seconds)}</span>
      </Link>
      <Button
        size="sm"
        variant="outline"
        aria-label="Aufnahme stoppen"
        onClick={() => void stop().catch((error: unknown) => toast.error(meetingError(error)))}
      >
        Stoppen
      </Button>
    </div>
  );
}
