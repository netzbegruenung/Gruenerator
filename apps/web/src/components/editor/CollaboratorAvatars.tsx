import { getUserAvatarApiPath } from '@gruenerator/shared/avatar';
import {
  Avatar,
  AvatarImage,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from '@gruenerator/ui';

import { resolveApiAssetUrl } from '@/utils/platform';

interface CollaboratorInfo {
  id: string;
  name: string;
  color: string;
  avatarRobotId?: number | null;
}

/**
 * Presence avatars for the editor top bar, rendered from `useCollaborators`
 * output. Shared by the docs and sheets editor pages.
 */
export const CollaboratorAvatars = ({ collaborators }: { collaborators: CollaboratorInfo[] }) => {
  if (collaborators.length === 0) return null;
  return (
    <AvatarGroup role="group" aria-label="Gerade im Dokument">
      {collaborators.slice(0, 5).map((c) => (
        // The person's name is the accessible name: a bare initial (the fallback)
        // or an image without alt told a screen reader nothing (WCAG 4.1.2).
        <Avatar key={c.id} size="sm" title={c.name} role="img" aria-label={c.name}>
          {/* Only signed-in people carry a robot id; guests have no profile picture. */}
          {c.avatarRobotId ? (
            <AvatarImage src={resolveApiAssetUrl(`/api${getUserAvatarApiPath(c.id)}`)} alt="" />
          ) : null}
          <AvatarFallback aria-hidden="true" style={{ backgroundColor: c.color, color: 'white' }}>
            {c.name.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      ))}
      {collaborators.length > 5 && <AvatarGroupCount>+{collaborators.length - 5}</AvatarGroupCount>}
    </AvatarGroup>
  );
};
