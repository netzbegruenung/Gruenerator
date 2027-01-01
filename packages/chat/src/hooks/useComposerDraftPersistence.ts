import { useAui, useAuiEvent, useAuiState } from '@assistant-ui/react';
import { useEffect, useRef } from 'react';

import { clearDraft, draftGeneration, loadDraft, saveDraft } from '../lib/composerDrafts';
import { isThreadTemporary } from '../runtime/GrueneratorThreadListAdapter';

const SAVE_DEBOUNCE_MS = 300;

/**
 * Hält den ungesendeten Text des Thread-Composers je Thread fest, damit ein
 * Wechsel in einen anderen Chat oder ein Reload ihn nicht verwirft.
 *
 * - Getippt, aus dem Verlauf geholt oder nach einem Fehler zurückgegeben
 *   (`user`, `recall`, `return`): entprellt speichern.
 * - Gesendet oder zurückgesetzt (`send`, `reset`): sofort löschen.
 * - `external` (auch die eigene Wiederherstellung): nicht anfassen.
 *
 * Nie gespeichert wird in einem temporären Chat, in einem Thread ohne
 * `remoteId` (vor dem ersten Senden) und aus Bearbeiten-Composern.
 */
export function useComposerDraftPersistence(): void {
  const aui = useAui();
  const threadId = useAuiState((s) => s.threadListItem.id);
  const remoteId = useAuiState((s) => s.threadListItem.remoteId ?? null);

  const current = useRef({ threadId, remoteId });
  current.current = { threadId, remoteId };
  const pending = useRef<{ remoteId: string; text: string; generation: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    pending.current = null;
    if (next && next.generation === draftGeneration()) saveDraft(next.remoteId, next.text);
  };

  // Ein Thread-Wechsel mitten im Entprellen schreibt den Entwurf noch unter
  // dem Thread, in dem er getippt wurde.
  useEffect(() => flush, [remoteId]);

  useAuiEvent('composer.textChange', (event) => {
    if (event.messageId != null) return;
    const { threadId: activeThreadId, remoteId: activeRemoteId } = current.current;
    if (event.threadId !== activeThreadId || activeRemoteId == null) return;
    if (isThreadTemporary(activeRemoteId)) return;

    switch (event.origin) {
      case 'user':
      case 'recall':
      case 'return':
        pending.current = {
          remoteId: activeRemoteId,
          text: event.text,
          generation: draftGeneration(),
        };
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
        return;
      case 'send':
      case 'reset':
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        pending.current = null;
        clearDraft(activeRemoteId);
        return;
      case 'external':
        return;
    }
  });

  useEffect(() => {
    if (remoteId == null || isThreadTemporary(remoteId)) return;
    const draft = loadDraft(remoteId);
    if (draft == null) return;
    const composer = aui.composer();
    if (composer.getState().text !== '') return;
    composer.setText(draft, { origin: 'external' });
  }, [aui, remoteId]);
}
