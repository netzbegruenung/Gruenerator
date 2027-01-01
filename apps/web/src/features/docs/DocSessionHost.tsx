import {
  classifyAuthFailure,
  toCollaborationUser,
  useCollaboration,
  useSyncGate,
} from '@gruenerator/collab';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo } from 'react';

import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useAuthStore } from '../../stores/authStore';
import { useDesktopTabsStore } from '../../stores/desktopTabsStore';

import { documentQueryOptions } from './docQuery';
import { useDocSessionsStore } from './docSessions';

interface SessionUser {
  id: string;
  display_name?: string;
  email?: string;
}

/** One running session. Unmounting it closes the connection, the Y.Doc and the local copy. */
function DocSessionRunner({
  sessionId,
  documentId,
  user,
}: {
  sessionId: number;
  documentId: string;
  user: SessionUser;
}) {
  const config = useCollaborationConfig();
  const collab = useCollaboration({ documentId, user, config });
  const { provider, isSynced, ydoc, isLocalLoaded, authError } = collab;
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const presence = useMemo(() => toCollaborationUser(user), [user]);
  const accessLost = authError !== null && classifyAuthFailure(authError).durable;
  // Fetches nothing itself. It holds the page's data as long as the session, also offline.
  const { data: document } = useQuery({ ...documentQueryOptions(documentId), enabled: false });
  const documentGone = document === null;

  const publish = useDocSessionsStore((s) => s.publish);
  const prune = useDocSessionsStore((s) => s.prune);

  useLayoutEffect(() => {
    publish(sessionId, { ...collab, syncGate, accessLost, documentGone, presence });
  }, [publish, sessionId, collab, syncGate, accessLost, documentGone, presence]);
  // The provider is destroyed with this component: nobody may be handed it afterwards.
  useLayoutEffect(() => () => publish(sessionId, null), [publish, sessionId]);

  // A session that only waited for its changes to arrive ends with the last one.
  useEffect(() => {
    if (!provider) return;
    provider.on('unsyncedChanges', prune);
    return () => {
      provider.off('unsyncedChanges', prune);
    };
  }, [provider, prune]);

  return null;
}

/** Runs the sessions of `useDocSessionsStore`. Mounted once, by the desktop app's tabs. */
export default function DocSessionHost() {
  const sessions = useDocSessionsStore((s) => s.sessions);
  const prune = useDocSessionsStore((s) => s.prune);
  const endOtherUsers = useDocSessionsStore((s) => s.endOtherUsers);
  const tabs = useDesktopTabsStore((s) => s.tabs);

  const id = useAuthStore((s) => (s.user ? String(s.user.id) : null));
  const display_name = useAuthStore((s) => s.user?.display_name);
  const email = useAuthStore((s) => s.user?.email);
  const user = useMemo(() => (id ? { id, display_name, email } : null), [id, display_name, email]);

  useLayoutEffect(() => endOtherUsers(id), [endOtherUsers, id]);
  // A closed tab ends its session.
  useEffect(() => prune(), [prune, tabs]);

  if (!user) return null;
  return sessions
    .filter((session) => session.userId === user.id)
    .map(({ sessionId, documentId }) => (
      <DocSessionRunner key={sessionId} sessionId={sessionId} documentId={documentId} user={user} />
    ));
}
