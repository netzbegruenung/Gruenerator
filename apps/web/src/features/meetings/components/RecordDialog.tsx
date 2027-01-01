import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef } from 'react';
import { Navigate } from 'react-router-dom';

import { RECORDING_PATH } from '../paths';
import { useMacRecorder } from '../recorder/useLocalRecordings';
import { useRunningRecording } from '../recorder/useRunningRecording';

import { BrowserRecordPanel } from './BrowserRecordPanel';
import { MacRecordPanel } from './MacRecordPanel';

/** Mounted anew for every opening, so the consent is never still ticked. */
export function RecordDialog({ onClose }: { onClose: () => void }) {
  const consentRef = useRef<HTMLButtonElement>(null);
  const hasMacRecorder = useMacRecorder();
  const isRunning = useRunningRecording() !== null;
  if (isRunning) return <Navigate to={RECORDING_PATH} replace />;
  if (hasMacRecorder === null) return null;
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title="Meeting aufnehmen"
        description="Danach bekommst du Zusammenfassung, Beschlüsse und Aufgaben."
        className="sm:max-w-[440px]"
        initialFocus={consentRef}
      >
        {hasMacRecorder ? (
          <MacRecordPanel consentRef={consentRef} onClose={onClose} />
        ) : (
          <BrowserRecordPanel consentRef={consentRef} onClose={onClose} />
        )}
      </DialogFrame>
    </Dialog>
  );
}
