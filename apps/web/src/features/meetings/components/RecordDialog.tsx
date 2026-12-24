import { Dialog, DialogFrame } from '@gruenerator/ui';

import { useMeetingStore } from '../../desktop/stores/meetingStore';
import { useBrowserRecorder } from '../recorder/browserRecorder';
import { useMacRecorder } from '../recorder/useLocalRecordings';

import { BrowserRecordPanel } from './BrowserRecordPanel';
import { MacRecordPanel } from './MacRecordPanel';

/** Mounted anew for every opening, so the consent is never still ticked. Closing it stops nothing. */
export function RecordDialog({ onClose }: { onClose: () => void }) {
  const hasMacRecorder = useMacRecorder();
  const isMacIdle = useMeetingStore((store) => store.phase === 'idle');
  const isBrowserIdle = useBrowserRecorder((store) => store.phase !== 'recording');
  if (hasMacRecorder === null) return null;
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title="Meeting aufnehmen"
        description="Danach bekommst du Zusammenfassung, Beschlüsse und Aufgaben."
        hideDescription={!isMacIdle || !isBrowserIdle}
        className="sm:max-w-[440px]"
      >
        {hasMacRecorder ? (
          <MacRecordPanel onClose={onClose} />
        ) : (
          <BrowserRecordPanel onClose={onClose} />
        )}
      </DialogFrame>
    </Dialog>
  );
}
