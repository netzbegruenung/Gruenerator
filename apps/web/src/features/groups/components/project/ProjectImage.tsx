import { cn } from '@gruenerator/ui';

import { resolveApiAssetUrl } from '../../../../utils/platform';
import { getGroupInitials } from '../../hooks/useGroups';

/** Bild des Projekts, sonst seine Initialen; die Größe kommt von außen. */
export function ProjectImage({
  groupId,
  name,
  avatarUrl,
  pending = false,
}: {
  groupId: string;
  name: string;
  /** Dateiname auf dem Server; er wechselt mit jedem Bild und hält so den Browser-Cache frisch. */
  avatarUrl: string | null;
  pending?: boolean;
}) {
  return (
    <span
      className={cn(
        'grid size-full place-items-center overflow-hidden rounded-full bg-primary-100 font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-100',
        pending && 'animate-pulse'
      )}
    >
      {avatarUrl ? (
        <img
          src={resolveApiAssetUrl(
            `/api/auth/groups/${groupId}/avatar?v=${encodeURIComponent(avatarUrl)}`
          )}
          alt=""
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{getGroupInitials(name)}</span>
      )}
    </span>
  );
}
