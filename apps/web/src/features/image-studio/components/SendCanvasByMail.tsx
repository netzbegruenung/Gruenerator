import { sendSharepicMail, sharepicMailSentMessage } from '@gruenerator/shared/api';
import { useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';

/**
 * Sub-page „Per Mail senden“: the server renders every page of the stored
 * design and mails them as PNGs to the person's own address (#6490). There is
 * no recipient field on purpose — see `sharepicMailContract`.
 */
export function SendCanvasByMail({ canvasId }: { canvasId: string }) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(sent ?? '', 'polite');
  useAnnouncement(error ?? '', 'assertive');

  const submit = async () => {
    setSending(true);
    setError(null);
    const result = await sendSharepicMail({ source: 'canvas', canvasId });
    setSending(false);
    if (result.ok) setSent(sharepicMailSentMessage(result));
    else setError(result.error);
  };

  if (sent) {
    return (
      <div className="flex flex-col gap-1 py-2 text-sm text-[var(--editor-text)]">
        <p className="m-0 font-semibold">{sent}</p>
        <p className="m-0 text-[var(--editor-text-muted)]">
          Jede Seite hängt als eigene PNG an der Mail.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 py-1 text-sm text-[var(--editor-text)]">
      <p className="m-0">
        Wir senden alle Seiten dieses Designs als PNG an die E-Mail-Adresse deines Kontos.
      </p>
      {error && <p className="m-0 text-xs text-[var(--editor-danger-fg)]">{error}</p>}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={sending}
        aria-busy={sending}
        className="flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border-none bg-[var(--editor-green-deep)] text-sm font-semibold text-white disabled:cursor-default disabled:opacity-50"
      >
        {sending ? 'Wird gesendet…' : 'An mich senden'}
      </button>
    </div>
  );
}
