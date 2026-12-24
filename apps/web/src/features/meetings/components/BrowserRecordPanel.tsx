import { useConfirm } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import { useBrowserRecorder } from '../recorder/browserRecorder';
import { submitRecording } from '../recorder/submissions';

import { plainButton, primaryButton } from './buttons';
import { Consent } from './Consent';
import { RecordingClock } from './RecordingClock';

export function BrowserRecordPanel({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const userId = useAuthStore((store) => store.user?.id ?? null);
  const { phase, seconds, error, start, stop, discard } = useBrowserRecorder();
  const [hasConsent, setHasConsent] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const consentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => consentRef.current?.focus(), []);

  if (phase === 'recording') {
    const finish = async () => {
      setIsStopping(true);
      const recording = await stop();
      onClose();
      if (recording) await submitRecording(queryClient, { source: 'browser', ...recording });
    };
    const throwAway = async () => {
      const confirmed = await confirm({
        title: 'Aufnahme verwerfen?',
        description: 'Sie lässt sich danach nicht wiederherstellen.',
        confirmLabel: 'Verwerfen',
      });
      if (!confirmed) return;
      await discard();
      onClose();
    };
    return (
      <>
        <RecordingClock label="Aufnahme läuft" seconds={seconds} isLive />
        <p className="m-0 text-center text-sm text-muted-foreground">
          Lass das Gerät entsperrt und diese Seite offen, solange aufgenommen wird.
        </p>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            className={primaryButton}
            disabled={isStopping}
            onClick={() => void finish()}
          >
            Beenden
          </button>
          <button
            type="button"
            className={plainButton}
            disabled={isStopping}
            onClick={() => void throwAway()}
          >
            Verwerfen
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="m-0">Aufgenommen wird nur dein Mikrofon.</p>
      <Consent ref={consentRef} checked={hasConsent} onChange={setHasConsent} />
      {error && (
        <p role="alert" className="m-0 text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className={primaryButton}
          disabled={!hasConsent || phase === 'starting' || !userId}
          onClick={() => void start(userId ?? '')}
        >
          Starten
        </button>
        <button type="button" className={plainButton} onClick={onClose}>
          Abbrechen
        </button>
      </div>
    </>
  );
}
