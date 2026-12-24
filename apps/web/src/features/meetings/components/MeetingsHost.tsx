import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { isDesktopApp } from '../../../utils/platform';
import MeetingIndicator from '../../desktop/components/MeetingIndicator';
import { useBrowserRecorder } from '../recorder/browserRecorder';
import { submitRecording } from '../recorder/submissions';
import { useIsRecordDialogOpen } from '../recorder/useIsRecordDialogOpen';
import { useDiscardTranscribed } from '../recorder/useLocalRecordings';

import { RecordingPill } from './RecordingPill';

function BrowserIndicator() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isDialogOpen = useIsRecordDialogOpen();
  const { phase, seconds, stop } = useBrowserRecorder();
  if (phase !== 'recording' || isDialogOpen) return null;
  const finish = async () => {
    const recording = await stop();
    if (!recording) return;
    void navigate('/meetings');
    await submitRecording(queryClient, { source: 'browser', ...recording });
  };
  return <RecordingPill label="Aufnahme läuft" seconds={seconds} onStop={() => void finish()} />;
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
