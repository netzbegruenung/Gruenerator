/**
 * „Als Blogartikel verwenden …“ in the docs editor: the dialog, and the duplicate it offers to
 * somebody who does not own the document.
 */
import { lazyWithRetry, useDuplicateDocument } from '@gruenerator/docs';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** History state of a copy made from the dialog: it continues there. */
const CONTINUE = { connectBlog: true };

const ConnectBlogDialog = lazyWithRetry(() =>
  import('@gruenerator/sites/blog/ConnectBlogDialog').then((m) => ({
    default: m.ConnectBlogDialog,
  }))
);

export function useBlogConnect({
  documentId,
  ownsDocument,
  userId,
  onConnected,
}: {
  documentId: string | null;
  ownsDocument: boolean;
  userId: string | null;
  onConnected: () => void;
}) {
  const navigate = useNavigate();
  const { mutateAsync } = useDuplicateDocument();
  const [connectFor, setConnectFor] = useState<string | null>(null);
  const location = useLocation();

  // The route unmounts the editor while it loads the copy, so the intent travels in the history
  // entry. Read once and removed: a reload or going back and forth must not open it again.
  const continued =
    typeof location.state === 'object' &&
    location.state !== null &&
    'connectBlog' in location.state;
  if (continued && connectFor !== documentId) setConnectFor(documentId);
  useEffect(() => {
    if (!continued) return;
    const { pathname, search, hash } = location;
    void navigate({ pathname, search, hash }, { replace: true, state: null });
  }, [continued, location, navigate]);

  const duplicate = useCallback(
    async (state?: typeof CONTINUE) => {
      if (!documentId) return;
      const { toast } = await import('sonner');
      try {
        const copy = await mutateAsync(documentId);
        toast.success('Kopie angelegt');
        void navigate(`/office/${copy.id}`, { state });
      } catch {
        toast.error('Duplizieren fehlgeschlagen');
      }
    },
    [documentId, mutateAsync, navigate]
  );

  const openConnect = useCallback(() => setConnectFor(documentId), [documentId]);

  const connectDialog = connectFor !== null && connectFor === documentId && userId && (
    <Suspense fallback={null}>
      <ConnectBlogDialog
        key={documentId}
        documentId={connectFor}
        ownsDocument={ownsDocument}
        userId={userId}
        onDuplicate={() => void duplicate(CONTINUE)}
        onConnected={() => {
          setConnectFor(null);
          onConnected();
        }}
        onClose={() => setConnectFor(null)}
      />
    </Suspense>
  );

  return { openConnect, connectDialog, duplicate };
}
