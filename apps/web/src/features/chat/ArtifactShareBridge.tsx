/**
 * Opens the existing share dialogs for the artifact in the chat panel header.
 *
 * Same plumbing as ChatSourceReader — a module-level slot, because the caller
 * is a plain callback inside GlobalChatProvider's memoized config and the
 * dialog needs component state. Both dialogs pull editor code, so they load on
 * the first share click.
 */

import { type ArtifactShareTarget } from '@gruenerator/chat';
import { Suspense, lazy, useEffect, useState } from 'react';

const ShareCanvasDialog = lazy(() =>
  import('../image-studio/components/ShareCanvasDialog').then((m) => ({
    default: m.ShareCanvasDialog,
  }))
);
const ChatOfficeShareDialog = lazy(() =>
  import('./ChatOfficeShareDialog').then((m) => ({ default: m.ChatOfficeShareDialog }))
);

let openShare: ((target: ArtifactShareTarget) => void) | null = null;

/** Called from the chat config; a no-op until the bridge has mounted. */
export function requestArtifactShare(target: ArtifactShareTarget): void {
  openShare?.(target);
}

export function ArtifactShareBridge() {
  const [target, setTarget] = useState<ArtifactShareTarget | null>(null);

  useEffect(() => {
    openShare = setTarget;
    return () => {
      if (openShare === setTarget) openShare = null;
    };
  }, []);

  if (!target) return null;
  const close = () => setTarget(null);
  return (
    <Suspense fallback={null}>
      {target.kind === 'canvas' ? (
        <ShareCanvasDialog
          canvasId={target.canvasId}
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        />
      ) : (
        <ChatOfficeShareDialog
          target={{
            id: target.documentId,
            title: target.title,
            documentSubtype: target.subtype,
          }}
          onClose={close}
        />
      )}
    </Suspense>
  );
}
