import { useCollaboration } from '@gruenerator/collab';
import { useMemo } from 'react';

import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useAuthStore } from '../../stores/authStore';
import { getOrCreateGuestIdentity } from '../docs/guestIdentity';

/** Guests of a public link join with the docs guest identity and are always read-only.
 * Same session as the boards: the PDF's Y.Doc lives in the collaborative_documents room. */
export function usePdfCollab(documentId: string, guest = false) {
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

  const guestIdentity = useMemo(() => (guest ? getOrCreateGuestIdentity() : null), [guest]);
  const collab = useCollaboration({
    documentId,
    user: guest ? null : collaborationUser,
    config,
    isGuest: guest,
    guestId: guestIdentity?.guestId,
    guestName: guestIdentity?.guestName,
  });
  return {
    ydoc: collab.ydoc,
    provider: collab.provider,
    isConnected: collab.isConnected,
    isSynced: collab.isSynced,
    isLocalLoaded: collab.isLocalLoaded,
    isReadOnly: guest || collab.isReadOnly,
    authError: collab.authError,
  };
}
