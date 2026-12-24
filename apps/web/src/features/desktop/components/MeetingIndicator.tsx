import { useEffect } from 'react';
import { PiRecordFill } from 'react-icons/pi';
import { Link, useLocation } from 'react-router-dom';

import { formatElapsed } from '../../transkription/hooks/useElapsedTime';
import { meetingBridge } from '../meetingBridge';
import { useMeetingStore } from '../stores/meetingStore';

/** Where `MeetingRecorder` shows the recording itself. */
function useIsRecorderOpen(): boolean {
  const { pathname, search } = useLocation();
  return pathname === '/vertonen' && new URLSearchParams(search).get('modus') === 'audio-zu-text';
}

/** Keeps a running meeting recording in sight on every other page. Mounted once, in the desktop app. */
export default function MeetingIndicator() {
  const isRecorderOpen = useIsRecorderOpen();
  const { phase, seconds, sync } = useMeetingStore();
  const isVisible = phase !== 'idle' && !isRecorderOpen;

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
