import { type ArtifactShareTarget } from '@gruenerator/chat';

import apiClient from '../../components/utils/apiClient';
import { webAppDocsAdapter } from '../docs/docsAdapter';

/** The studio route the canvas share dialog links to and „Im Studio öffnen“ lands on. */
const studioCanvasPath = (canvasId: string) => `/studio/canvas/${canvasId}`;

/**
 * Whether the link opens for people beyond the owner and collaborators. Reads
 * the same `/docs/:id/share` the share dialogs read (docs, sheets and canvas all
 * live in collaborative_documents); null when it can't be read.
 */
async function isSharedBeyondCollaborators(documentId: string): Promise<boolean | null> {
  try {
    const { data } = await apiClient.get<{ share_mode?: string }>(`/docs/${documentId}/share`);
    return typeof data?.share_mode === 'string' ? data.share_mode !== 'private' : null;
  } catch {
    return null;
  }
}

/**
 * Copies the link the share dialogs show for this artifact (canvas: its studio
 * route, document: the docs adapter's route) without opening a dialog. When the
 * artifact is not shared beyond its collaborators — or that can't be told — the
 * toast says who can open it and offers the share dialog.
 */
export async function copyArtifactLink(target: ArtifactShareTarget): Promise<boolean> {
  const canvasId =
    target.kind === 'canvas'
      ? target.canvasId
      : target.subtype === 'canvas'
        ? target.documentId
        : null;
  const path = canvasId
    ? studioCanvasPath(canvasId)
    : webAppDocsAdapter.getDocumentUrl((target as { documentId: string }).documentId);
  const shareId = canvasId ?? (target as { documentId: string }).documentId;
  const { toast } = await import('sonner');
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
  } catch {
    toast.error('Link konnte nicht kopiert werden');
    return false;
  }
  if ((await isSharedBeyondCollaborators(shareId)) === true) {
    toast.success('Link kopiert');
  } else {
    toast.success('Link kopiert – nur Personen mit Zugriff können ihn öffnen', {
      action: {
        label: 'Freigabe ändern',
        onClick: () =>
          void import('./ArtifactShareBridge').then((m) => m.requestArtifactShare(target)),
      },
    });
  }
  return true;
}

/** A canvas copy lives in the studio; the panel stays on the original. */
export async function announceCanvasCopy(newCanvasId: string): Promise<void> {
  const { toast } = await import('sonner');
  toast.success('Kopie erstellt', {
    action: {
      label: 'Im Studio öffnen',
      onClick: () => window.open(studioCanvasPath(newCanvasId), '_blank', 'noopener,noreferrer'),
    },
  });
}
