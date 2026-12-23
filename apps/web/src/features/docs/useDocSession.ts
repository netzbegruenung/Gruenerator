import { useCollaboration, useSyncGate } from '@gruenerator/collab';
import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect } from 'react';

import { isDesktopApp, isInlineEmbed } from '../../utils/platform';

import { documentQueryOptions } from './docQuery';
import { type Collaboration, useDocSessionsStore } from './docSessions';

import type { SyncGate, UseCollaborationOptions } from '@gruenerator/collab';

/**
 * The collaboration session of the document on screen, with its sync gate.
 *
 * In the browser, and for guests, it lives as long as the page. In the desktop app it runs in
 * `DocSessionHost` and stays for the return to its tab. Only for editors that can bind to the
 * same Y.Doc a second time: the sheets bridge cannot, it numbers its log entries per Y.Doc
 * client from zero.
 */
export function useDocSession(
  options: UseCollaborationOptions
): Collaboration & { syncGate: SyncGate } {
  const { documentId } = options;
  const userId = options.user?.id ?? null;
  const keptFor = isDesktopApp() && !isInlineEmbed() && documentId ? userId : null;

  const own = useCollaboration(keptFor ? { ...options, documentId: '' } : options);
  const ownGate = useSyncGate(own.provider, own.isSynced, own.ydoc, own.isLocalLoaded);

  const queryClient = useQueryClient();
  useLayoutEffect(() => {
    if (!keptFor) return;
    const { show, hide } = useDocSessionsStore.getState();
    // Rights, title and trash state may have changed while the document was hidden.
    if (show(documentId, keptFor)) {
      void queryClient.invalidateQueries({
        queryKey: documentQueryOptions(documentId).queryKey,
        exact: true,
      });
    }
    return () => hide(documentId);
  }, [keptFor, documentId, queryClient]);

  const live = useDocSessionsStore((state) =>
    keptFor
      ? state.sessions.find(
          (s) => s.visible && s.documentId === documentId && s.userId === keptFor
        )?.live
      : null
  );

  if (!keptFor) return { ...own, syncGate: ownGate };
  return (
    live ?? {
      ydoc: own.ydoc,
      provider: null,
      isConnected: false,
      isSynced: false,
      isLocalLoaded: false,
      authError: null,
      isReadOnly: false,
      syncGate: 'waiting',
    }
  );
}
