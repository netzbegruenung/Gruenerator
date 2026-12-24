import { useEffect, useRef, useState } from 'react';
import { PiRecordFill } from 'react-icons/pi';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { formatElapsed } from '../../transkription/hooks/useElapsedTime';
import { meetingBridge, meetingError } from '../meetingBridge';
import { useMeetingSettingsStore } from '../stores/meetingSettingsStore';
import { useMeetingStore } from '../stores/meetingStore';

/** Where `MeetingRecorder` shows the recording itself. */
function useIsRecorderOpen(): boolean {
  const { pathname, search } = useLocation();
  return pathname === '/vertonen' && new URLSearchParams(search).get('modus') === 'audio-zu-text';
}

/** Registers ⌃⌥⌘M for as long as the person may record. */
function useMeetingShortcut() {
  const isAdmin = useCanSeeAdminTools();
  const isShortcutOn = useMeetingSettingsStore((settings) => settings.isShortcutOn);
  const [isSupported, setIsSupported] = useState(false);
  const isOn = isSupported && isAdmin && isShortcutOn;

  useEffect(() => void meetingBridge.isSupported().then(setIsSupported), []);

  useEffect(() => {
    if (!isSupported) return;
    meetingBridge.setShortcut(isOn).then(
      () => useMeetingStore.setState({ shortcutError: null }),
      (error: unknown) => useMeetingStore.setState({ shortcutError: meetingError(error) })
    );
  }, [isSupported, isOn]);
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
      if (!isOpen.current) void navigate('/transkription');
    };
    const listening = meetingBridge.onOpen(() => {
      useMeetingStore.setState({ isRequested: true });
      open();
    });
    const unsubscribe = useMeetingStore.subscribe(({ finishedId }, previous) => {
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
  const isRecorderOpen = useIsRecorderOpen();
  const { phase, seconds, sync } = useMeetingStore();
  const isVisible = phase !== 'idle' && !isRecorderOpen;
  useMeetingShortcut();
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

  if (!isVisible) return null;
  return (
    <Link
      to="/transkription"
      className="fixed top-12 right-4 z-[9998] flex items-center gap-xs rounded-full border border-grey-300 bg-background px-md py-xs text-sm text-foreground no-underline shadow-lg hover:bg-hover-alt dark:border-grey-600"
    >
      <PiRecordFill aria-hidden className="text-red-600 dark:text-red-400" />
      {phase === 'paused' ? 'Aufnahme pausiert' : 'Aufnahme läuft'}{' '}
      <span className="tabular-nums">{formatElapsed(seconds)}</span>
    </Link>
  );
}
