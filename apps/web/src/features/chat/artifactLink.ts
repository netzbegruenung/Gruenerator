import { type ArtifactShareTarget } from '@gruenerator/chat';

import { webAppDocsAdapter } from '../docs/docsAdapter';

/**
 * Copies the link the share dialogs show for this artifact (canvas: its studio
 * route, document: the docs adapter's route) without opening a dialog.
 */
export async function copyArtifactLink(target: ArtifactShareTarget): Promise<boolean> {
  const path =
    target.kind === 'canvas'
      ? `/studio/canvas/${target.canvasId}`
      : target.subtype === 'canvas'
        ? `/studio/canvas/${target.documentId}`
        : webAppDocsAdapter.getDocumentUrl(target.documentId);
  const { toast } = await import('sonner');
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    toast.success('Link kopiert');
    return true;
  } catch {
    toast.error('Link konnte nicht kopiert werden');
    return false;
  }
}
