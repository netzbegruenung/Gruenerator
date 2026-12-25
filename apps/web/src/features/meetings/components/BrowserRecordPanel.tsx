import { useState, type Ref } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import { useBrowserRecorder } from '../recorder/browserRecorder';

import { plainButton, primaryButton } from './buttons';
import { Consent } from './Consent';
import { ErrorText } from './ErrorText';

/** Asks for the consent. Once the recording runs, `RecordDialog` leads to its page. */
export function BrowserRecordPanel({
  consentRef,
  onClose,
}: {
  consentRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}) {
  const userId = useAuthStore((store) => store.user?.id ?? null);
  const { phase, error, start } = useBrowserRecorder();
  const [hasConsent, setHasConsent] = useState(false);

  return (
    <>
      <p className="m-0">
        Aufgenommen wird nur dein Mikrofon. Lass das Gerät entsperrt, solange aufgenommen wird.
      </p>
      <Consent ref={consentRef} checked={hasConsent} onChange={setHasConsent} />
      {error && <ErrorText>{error}</ErrorText>}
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
