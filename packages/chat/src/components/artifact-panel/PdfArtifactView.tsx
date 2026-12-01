import { useEffect, useState } from 'react';

import { useChatConfigStore } from '../../stores/chatConfigStore';

type PdfState =
  | { status: 'loading' }
  | { status: 'ready'; blobUrl: string }
  | { status: 'gone' }
  | { status: 'error' };

/**
 * Docked PDF: the authenticated bytes go through the injected config fetch
 * (cookies on web, Bearer on desktop) into a blob URL shown by the browser's
 * own PDF viewer. The blob URL is revoked on unmount and on URL change.
 */
export function PdfArtifactView({ url, title }: { url: string; title: string }) {
  const [state, setState] = useState<PdfState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let blobUrl: string | null = null;
    setState({ status: 'loading' });
    void (async () => {
      try {
        const response = await useChatConfigStore.getState().fetch(url, { method: 'GET' });
        // Only an expired asset is "gone"; auth, network and server failures
        // are retryable and must not read as an expired file.
        if (response.status === 404 || response.status === 410) {
          if (!cancelled) setState({ status: 'gone' });
          return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const created = URL.createObjectURL(await response.blob());
        if (cancelled) {
          URL.revokeObjectURL(created);
          return;
        }
        blobUrl = created;
        setState({ status: 'ready', blobUrl: created });
      } catch {
        if (!cancelled) setState({ status: 'error' });
      }
    })();
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [url, attempt]);

  if (state.status === 'gone') {
    return <p className="p-4 text-sm text-foreground-muted">PDF nicht mehr verfügbar</p>;
  }
  if (state.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-2 p-4 text-sm text-foreground-muted">
        <p>PDF konnte nicht geladen werden</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="rounded-full border border-border px-3 py-1 text-foreground hover:bg-primary/10"
        >
          Erneut versuchen
        </button>
      </div>
    );
  }
  if (state.status === 'loading') {
    return (
      <p role="status" className="p-4 text-sm text-foreground-muted">
        PDF wird geladen …
      </p>
    );
  }
  return <iframe title={title} src={state.blobUrl} className="h-full w-full border-0" />;
}
