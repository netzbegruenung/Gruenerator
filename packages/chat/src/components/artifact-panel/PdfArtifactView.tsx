import { useEffect, useState } from 'react';

import { useChatConfigStore } from '../../stores/chatConfigStore';

type PdfState = { status: 'loading' } | { status: 'ready'; blobUrl: string } | { status: 'gone' };

/**
 * Docked PDF: the authenticated bytes go through the injected config fetch
 * (cookies on web, Bearer on desktop) into a blob URL shown by the browser's
 * own PDF viewer. The blob URL is revoked on unmount and on URL change.
 */
export function PdfArtifactView({ url, title }: { url: string; title: string }) {
  const [state, setState] = useState<PdfState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let blobUrl: string | null = null;
    setState({ status: 'loading' });
    void (async () => {
      try {
        const response = await useChatConfigStore.getState().fetch(url, { method: 'GET' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const created = URL.createObjectURL(await response.blob());
        if (cancelled) {
          URL.revokeObjectURL(created);
          return;
        }
        blobUrl = created;
        setState({ status: 'ready', blobUrl: created });
      } catch {
        if (!cancelled) setState({ status: 'gone' });
      }
    })();
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [url]);

  if (state.status === 'gone') {
    return <p className="p-4 text-sm text-foreground-muted">PDF nicht mehr verfügbar</p>;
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
