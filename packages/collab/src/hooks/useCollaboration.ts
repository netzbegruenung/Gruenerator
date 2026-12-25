import { useCallback } from 'react';
import {
  useCollaboration as useCollaborationSession,
  type CollaborationConfig,
  type CollaborationState,
} from '@ggraphic/collab';

import { generateUserColor } from '../utils';
import { classifyAuthFailure } from '../lib/authErrors';
import { GRUENERATOR_DOC_CACHE } from '../lib/cacheRegistry';
import { isAwarenessOnlyRoom } from '../lib/roomTypes';

import type { CollaborationUser } from '../types';

export type { CollaborationConfig };

const isCachedRoom = (documentId: string) => !isAwarenessOnlyRoom(documentId);

export interface UseCollaborationOptions {
  documentId: string;
  user: {
    id: string;
    display_name?: string;
    email?: string;
    avatar_robot_id?: number | null;
  } | null;
  config: CollaborationConfig;
  isGuest?: boolean;
  guestId?: string;
  guestName?: string;
}

/** How a signed-in person appears to the others in a document. */
export function toCollaborationUser(
  user: NonNullable<UseCollaborationOptions['user']>
): CollaborationUser {
  return {
    id: user.id,
    name: user.display_name || user.email || 'Anonymous',
    color: generateUserColor(),
    avatarRobotId: user.avatar_robot_id ?? 1,
  };
}

/**
 * The Grünerator's collaboration session: the neutral `@ggraphic/collab` hook
 * with the F0 cache names, the room kinds of `services/hocuspocus` and its
 * auth reasons, and the guest/user awareness identity.
 */
export const useCollaboration = ({
  documentId,
  user,
  config,
  isGuest,
  guestId,
  guestName,
}: UseCollaborationOptions): CollaborationState => {
  const hasUser = !!user;
  const userId = user?.id;
  const displayName = user?.display_name;
  const email = user?.email;
  const avatarRobotId = user?.avatar_robot_id;

  const getAwarenessUser = useCallback((): CollaborationUser => {
    if (isGuest || !hasUser) {
      return { id: guestId || 'guest', name: guestName || 'Gast', color: generateUserColor() };
    }
    return toCollaborationUser({
      id: userId!,
      display_name: displayName,
      email,
      avatar_robot_id: avatarRobotId,
    });
  }, [isGuest, hasUser, userId, displayName, email, avatarRobotId, guestId, guestName]);

  return useCollaborationSession({
    documentId,
    config,
    anonymous: !!isGuest,
    canConnect: !!isGuest || hasUser,
    getAwarenessUser,
    getParameters: () => (isGuest && guestId ? { guestId, guestName: guestName || 'Gast' } : null),
    localCache: GRUENERATOR_DOC_CACHE,
    isCachedRoom,
    classifyAuthFailure,
  });
};
