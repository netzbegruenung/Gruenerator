import { useAuiState } from '@assistant-ui/store';
import { announce } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';

/**
 * Tells screen readers when a reply starts and how it ended (WCAG 4.1.3).
 * Only the two edges are announced — never the token stream, which would
 * drown everything else out. The stage line in between is announced by
 * `ProgressTracker`.
 */
export function useRunAnnouncements(isRunning: boolean): void {
  // Read at the falling edge: how the last assistant message ended.
  const endReason = useAuiState((s) => {
    const last = s.thread.messages.at(-1);
    if (last?.role !== 'assistant') return null;
    return last.status?.type === 'incomplete' ? last.status.reason : null;
  });
  const wasRunning = useRef(isRunning);

  useEffect(() => {
    if (isRunning === wasRunning.current) return;
    wasRunning.current = isRunning;
    if (isRunning) {
      announce('Antwort wird erstellt');
    } else if (endReason === 'error') {
      announce('Antwort fehlgeschlagen', 'assertive');
    } else if (endReason === 'cancelled') {
      announce('Antwort abgebrochen');
    } else {
      announce('Antwort fertig');
    }
  }, [isRunning, endReason]);
}
