import { isDesktopApp } from '../../../utils/platform';
import MeetingIndicator from '../../desktop/components/MeetingIndicator';
import { useBrowserRecorder } from '../recorder/browserRecorder';
import { useIsOnRecordingPage } from '../recorder/useIsOnRecordingPage';
import { useDiscardTranscribed } from '../recorder/useLocalRecordings';
import { useFinishBrowserRecording } from '../recorder/useRunningRecording';

import { RecordingPill } from './RecordingPill';

function BrowserIndicator() {
  const isOnRecordingPage = useIsOnRecordingPage();
  const { phase, seconds } = useBrowserRecorder();
  const finish = useFinishBrowserRecording();
  if ((phase !== 'recording' && phase !== 'paused') || isOnRecordingPage) return null;
  return (
    <RecordingPill
      label={phase === 'paused' ? 'Aufnahme pausiert' : 'Aufnahme läuft'}
      seconds={seconds}
      onStop={() => void finish()}
    />
  );
}

/** What meetings need on every page. Mounted once, next to the routes. */
export default function MeetingsHost() {
  useDiscardTranscribed();
  return (
    <>
      {isDesktopApp() && <MeetingIndicator />}
      <BrowserIndicator />
    </>
  );
}
