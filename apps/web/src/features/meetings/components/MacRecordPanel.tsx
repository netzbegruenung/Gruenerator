import { Switch } from '@gruenerator/ui';
import { useId, useState, type Ref } from 'react';
import { PiCopy } from 'react-icons/pi';

import { meetingError } from '../../desktop/meetingBridge';
import { useMeetingSettingsStore } from '../../desktop/stores/meetingSettingsStore';
import { useMeetingStore } from '../../desktop/stores/meetingStore';

import { plainButton, primaryButton } from './buttons';
import { Consent } from './Consent';
import { ErrorText } from './ErrorText';

const NOTICE =
  'Hinweis: Ich nehme dieses Gespräch mit dem Grünerator auf, um daraus ein Protokoll zu erstellen. Die Tonaufnahme wird spätestens nach 7 Tagen gelöscht. Bitte sagt Bescheid, wenn ihr nicht einverstanden seid.';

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

/** Asks for the consent. Rust owns the recording; `RecordDialog` leads to its page. */
export function MacRecordPanel({
  consentRef,
  onClose,
}: {
  consentRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}) {
  const [isWorking, setIsWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { error, start } = useMeetingStore();
  const handleStart = async () => {
    setMessage(null);
    setIsWorking(true);
    try {
      await start();
    } catch (reason) {
      setMessage(meetingError(reason));
    } finally {
      setIsWorking(false);
    }
  };
  const problem = message ?? error;
  return (
    <>
      {problem && <ErrorText>{problem}</ErrorText>}
      <Ready
        consentRef={consentRef}
        isWorking={isWorking}
        onStart={() => void handleStart()}
        onClose={onClose}
      />
    </>
  );
}
