import { type ArtifactExportFormat } from '@gruenerator/contracts';
import { subtypeToArtifactKind } from '@gruenerator/shared/docs';
import { create } from 'zustand';

import { notifyError } from '../../lib/notify';
import {
  useArtifactLiveStore,
  type ActiveArtifact,
  type ThreadArtifactRef,
} from '../../stores/artifactLiveStore';
import { useChatConfigStore, type ArtifactShareTarget } from '../../stores/chatConfigStore';
import { useSharepicLiveStore, type ActiveSharepic } from '../../stores/sharepicLiveStore';

export type ArtifactActionTarget =
  | { kind: 'document'; documentId: string; title: string }
  | { kind: 'canvas'; canvasId: string; title: string };

/** What a title-menu action can act on; null where there is nothing to rename or copy. */
export function artifactActionTarget(ref: ThreadArtifactRef): ArtifactActionTarget | null {
  if (ref.kind === 'sharepic') {
    const { canvasId } = ref.variant;
    if (!canvasId) return null;
    return { kind: 'canvas', canvasId, title: ref.variant.altText?.trim() ?? '' };
  }
  const artifact = ref.artifact;
  if (artifact.type !== 'document') return null;
  const kind = subtypeToArtifactKind(artifact.subtype);
  if (kind === 'pdf' || kind === 'explainable') return null;
  // A deck the chat made is a canvas; its document id is the canvas id.
  if (artifact.subtype === 'canvas') {
    return { kind: 'canvas', canvasId: artifact.documentId, title: artifact.title };
  }
  return { kind: 'document', documentId: artifact.documentId, title: artifact.title };
}

/** What the host's share link needs; null where there is nothing to link (pdf, logs, code). */
export function artifactShareTarget(ref: ThreadArtifactRef): ArtifactShareTarget | null {
  if (ref.kind === 'sharepic') {
    return ref.variant.canvasId
      ? {
          kind: 'canvas',
          canvasId: ref.variant.canvasId,
          title: ref.variant.altText?.trim() ?? '',
        }
      : null;
  }
  const artifact = ref.artifact;
  if (artifact.type !== 'document') return null;
  const kind = subtypeToArtifactKind(artifact.subtype);
  if (kind === 'pdf' || kind === 'explainable') return null;
  return {
    kind: 'document',
    documentId: artifact.documentId,
    title: artifact.title,
    subtype: artifact.subtype,
  };
}

/** Formats the docked editor can export; sharepics keep their „Herunterladen“. */
export function exportFormatsFor(ref: ThreadArtifactRef): ArtifactExportFormat[] {
  if (ref.kind !== 'artifact' || ref.artifact.type !== 'document') return [];
  const kind = subtypeToArtifactKind(ref.artifact.subtype);
  if (kind === 'doc') return ['docx', 'pdf', 'odt', 'md', 'txt'];
  if (kind === 'sheet') return ['xlsx', 'ods', 'csv'];
  return [];
}

function targetUrl(target: ArtifactActionTarget): string {
  return target.kind === 'document'
    ? `/api/docs/${encodeURIComponent(target.documentId)}`
    : `/api/canvas/${encodeURIComponent(target.canvasId)}`;
}

async function failureMessage(response: Response, fallback: string): Promise<string> {
  // swallow-ok: an unreadable error body falls back to the HTTP status, still shown.
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
    return body.error;
  }
  return fallback;
}

function applyTitle(target: ArtifactActionTarget, title: string): void {
  // A chat deck is a `document` artifact (subtype canvas) whose documentId is
  // the canvas id, so a canvas rename has to patch those too.
  const id = target.kind === 'document' ? target.documentId : target.canvasId;
  const patchArtifact = <T extends ActiveArtifact>(artifact: T): T =>
    artifact.type === 'document' && artifact.documentId === id ? { ...artifact, title } : artifact;
  useArtifactLiveStore.setState((state) => ({
    activeArtifact: state.activeArtifact ? patchArtifact(state.activeArtifact) : null,
    history: state.history.map((ref) =>
      ref.kind === 'artifact' ? { kind: 'artifact', artifact: patchArtifact(ref.artifact) } : ref
    ),
  }));
  if (target.kind === 'document') return;
  // A sharepic is named by its first slide's text (`altText`, see sharepicHeading).
  const patch = (variant: ActiveSharepic): ActiveSharepic =>
    variant.canvasId === target.canvasId ? { ...variant, altText: title } : variant;
  const active = useSharepicLiveStore.getState().activeVariant;
  if (active) useSharepicLiveStore.setState({ activeVariant: patch(active) });
  useArtifactLiveStore.setState((state) => ({
    history: state.history.map((ref) =>
      ref.kind === 'sharepic' ? { kind: 'sharepic', variant: patch(ref.variant) } : ref
    ),
  }));
}

/**
 * The chat card carries the title from its creation payload; the document may
 * have been renamed since. Reads the current one (`GET /api/docs/:id`, a
 * collaborative document with `title`) and patches panel and history when it
 * differs. Failures are silent: the card title stays.
 */
export async function refreshDocumentTitle(documentId: string): Promise<void> {
  try {
    const response = await useChatConfigStore
      .getState()
      .fetch(`/api/docs/${encodeURIComponent(documentId)}`);
    if (!response.ok) return;
    const body = (await response.json()) as { title?: unknown } | null;
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title) return;
    applyTitle({ kind: 'document', documentId, title }, title);
  } catch {
    // swallow-ok: the card's title stays.
  }
}

/** Saves a new title and mirrors it into the open panel and the thread history. */
export async function renameArtifact(
  target: ArtifactActionTarget,
  title: string
): Promise<boolean> {
  const next = title.trim();
  if (!next) return false;
  const fetchFn = useChatConfigStore.getState().fetch;
  try {
    const response = await fetchFn(targetUrl(target), {
      method: target.kind === 'document' ? 'PUT' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: next }),
    });
    if (!response.ok) {
      notifyError(
        'Umbenennen fehlgeschlagen',
        await failureMessage(response, `HTTP ${response.status}`)
      );
      return false;
    }
  } catch (error) {
    notifyError('Umbenennen fehlgeschlagen', error instanceof Error ? error.message : undefined);
    return false;
  }
  applyTitle(target, next);
  return true;
}

/** True while a copy request is in flight; the menu item disables itself on it. */
export const useDuplicatingStore = create<{ pending: boolean }>(() => ({ pending: false }));

/**
 * Where documents live, as the server builds it for every created doc and sheet
 * (`url: /office/<id>` in the document_created payload).
 */
const documentUrl = (documentId: string) => `/office/${documentId}`;

/**
 * Sharepics and carousels are named by the variant's `altText`, which a canvas
 * title PATCH does not touch and which does not survive a reload — no rename there.
 */
export function canRenameArtifact(ref: ThreadArtifactRef): boolean {
  return ref.kind === 'artifact' && artifactActionTarget(ref) !== null;
}

/**
 * Copies the artifact. A document copy opens in the panel; a canvas copy lives in
 * the studio only, so the panel stays on the original and the host offers the link.
 */
export async function duplicateArtifact(target: ArtifactActionTarget): Promise<boolean> {
  if (useDuplicatingStore.getState().pending) return false;
  useDuplicatingStore.setState({ pending: true });
  const fetchFn = useChatConfigStore.getState().fetch;
  const url =
    target.kind === 'document' ? `${targetUrl(target)}/duplicate` : `${targetUrl(target)}/clone`;
  try {
    const response = await fetchFn(url, { method: 'POST' });
    if (!response.ok) {
      notifyError(
        'Duplizieren fehlgeschlagen',
        await failureMessage(response, `HTTP ${response.status}`)
      );
      return false;
    }
    // swallow-ok: the copy exists; without a body the panel just stays on the original.
    const body: unknown = await response.json().catch(() => null);
    if (target.kind === 'canvas') {
      const copy = body as { newCanvasId?: unknown } | null;
      if (copy && typeof copy.newCanvasId === 'string') {
        useChatConfigStore.getState().onCanvasDuplicated?.(copy.newCanvasId);
      }
      return true;
    }
    const copy = body as { id?: unknown; title?: unknown; document_subtype?: unknown } | null;
    const active = useArtifactLiveStore.getState().activeArtifact;
    if (copy && typeof copy.id === 'string' && active?.type === 'document') {
      useArtifactLiveStore.getState().setActiveArtifact({
        id: `document-${copy.id}`,
        type: 'document',
        documentId: copy.id,
        subtype: typeof copy.document_subtype === 'string' ? copy.document_subtype : active.subtype,
        title: typeof copy.title === 'string' ? copy.title : active.title,
        url: documentUrl(copy.id),
      });
    }
    return true;
  } catch (error) {
    notifyError('Duplizieren fehlgeschlagen', error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    useDuplicatingStore.setState({ pending: false });
  }
}
