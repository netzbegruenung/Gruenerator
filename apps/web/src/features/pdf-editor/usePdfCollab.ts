import { useCollaboration } from '@gruenerator/collab';
import { useMemo } from 'react';

import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useAuthStore } from '../../stores/authStore';

/** Same session as the boards: the PDF's Y.Doc lives in the collaborative_documents room. */
export function usePdfCollab(documentId: string) {
  const user = useAuthStore((s) => s.user);
  const config = useCollaborationConfig();

  const collaborationUser = useMemo(
    () =>
      user
        ? {
            id: String(user.id),
            display_name: user.display_name,
            email: user.email,
            avatar_robot_id: user.avatar_robot_id ? Number(user.avatar_robot_id) : null,
          }
        : null,
    // Individual fields, so unrelated auth-store updates keep the identity stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.display_name, user?.email, user?.avatar_robot_id]
  );

  const collab = useCollaboration({ documentId, user: collaborationUser, config });
  return {
    ydoc: collab.ydoc,
    provider: collab.provider,
    isConnected: collab.isConnected,
    isSynced: collab.isSynced,
    isLocalLoaded: collab.isLocalLoaded,
    isReadOnly: collab.isReadOnly,
    authError: collab.authError,
  };
}
