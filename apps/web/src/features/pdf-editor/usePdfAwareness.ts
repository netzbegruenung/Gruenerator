import { useAwarenessState } from '@gruenerator/collab';
import { useCallback, useEffect } from 'react';

import { usePdfCommentsStore } from './pdfCommentsStore';
import { usePdfRemoteStore } from './pdfRemoteStore';
import { usePdfUiStore } from './pdfUiStore';

import type { HocuspocusProvider } from '@hocuspocus/provider';

export interface PdfRemoteSelection {
  clientId: number;
  name: string;
  color: string;
  selection: string[];
  fieldId: string | null;
  commentsVersion: number;
}

const sameRemotes = (a: PdfRemoteSelection[], b: PdfRemoteSelection[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Awareness state is `{ user, selection: string[], fieldId: string | null, commentsVersion: number }`.
 * Publishes the local selection and returns what the others have selected, for
 * the coloured frames the overlay layers draw.
 */
export function usePdfAwareness(
  provider: HocuspocusProvider | null,
  fieldId: string | null = null
): PdfRemoteSelection[] {
  const selection = usePdfUiStore((s) => s.selection);
  const commentsVersion = usePdfCommentsStore((s) => s.localVersion);

  useEffect(() => {
    provider?.awareness?.setLocalStateField('selection', selection);
  }, [provider, selection]);
  useEffect(() => {
    provider?.awareness?.setLocalStateField('fieldId', fieldId);
  }, [provider, fieldId]);

  useEffect(() => {
    provider?.awareness?.setLocalStateField('commentsVersion', commentsVersion);
  }, [provider, commentsVersion]);

  const selector = useCallback(
    (states: Map<number, Record<string, unknown>>, localClientId: number) => {
      const out: PdfRemoteSelection[] = [];
      states.forEach((state, clientId) => {
        const user = state['user'] as { name?: string; color?: string } | undefined;
        if (clientId === localClientId || !user) return;
        out.push({
          clientId,
          name: user.name ?? '',
          color: user.color ?? '#46962b',
          selection: Array.isArray(state['selection']) ? (state['selection'] as string[]) : [],
          fieldId: typeof state['fieldId'] === 'string' ? state['fieldId'] : null,
          commentsVersion:
            typeof state['commentsVersion'] === 'number' ? state['commentsVersion'] : 0,
        });
      });
      return out;
    },
    []
  );
  const remote = useAwarenessState(provider, selector, sameRemotes);
  useEffect(() => {
    usePdfRemoteStore.getState().setRemote(remote);
  }, [remote]);
  return remote;
}
