import {
  CollaboratorList,
  GroupShareControls,
  ShareLinkRow,
  ShareModeSelect,
  type ShareMode,
} from '@gruenerator/docs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  useAnnouncement,
} from '@gruenerator/ui';

import { useDocumentSharing } from '../../hooks/useDocumentSharing';

interface ShareVideoProjectDialogProps {
  /** The `collaborative_documents` id. */
  projectId: string;
  /** Where the project opens, `/studio/videoeditor/<slug>`. */
  href: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The editor needs a login: a public link would open a page nobody without one can use. */
const VIDEO_PROJECT_SHARE_MODES: readonly ShareMode[] = ['private', 'authenticated'];

/**
 * Giving people and projects access to a Video-Editor project. It is a
 * collaborative document, so the generic document share endpoints serve it;
 * only the link differs from a text document's (`/office/<id>`).
 */
export function ShareVideoProjectDialog({
  projectId,
  href,
  open,
  onOpenChange,
}: ShareVideoProjectDialogProps) {
  const {
    collaborators,
    shareSettings,
    userGroups,
    documentGroups,
    setShareMode,
    setSharePermission,
    revokeAccess,
    updatePermission,
    shareWithGroup,
    updateGroupPermission,
    unshareFromGroup,
    error,
  } = useDocumentSharing(projectId, { namespace: 'videoProject' });
  useAnnouncement(error ?? '', 'assertive');

  if (!shareSettings) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Videoprojekt teilen</DialogTitle>
            <DialogDescription>Lade Freigabe-Einstellungen …</DialogDescription>
          </DialogHeader>
          {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[28rem]">
        <DialogHeader>
          <DialogTitle>Videoprojekt teilen</DialogTitle>
          <DialogDescription>
            {shareSettings.share_mode === 'private'
              ? 'Nur Projekte und Personen mit Zugriff können dieses Videoprojekt öffnen. Schalte den Link ein, um weitere Personen einzuladen.'
              : 'Wer den Link öffnet und angemeldet ist, kann das Videoprojekt im Video-Editor öffnen.'}
          </DialogDescription>
        </DialogHeader>

        <ShareModeSelect
          value={shareSettings.share_mode}
          onChange={(mode) => setShareMode.mutate(mode)}
          disabled={setShareMode.isPending}
          modes={VIDEO_PROJECT_SHARE_MODES}
        />

        {shareSettings.share_mode !== 'private' && (
          <ShareLinkRow
            shareUrl={`${window.location.origin}${href}`}
            linkPermission={shareSettings.share_permission}
            onLinkPermissionChange={(permission) => setSharePermission.mutate(permission)}
          />
        )}

        <GroupShareControls
          userGroups={userGroups}
          groupShares={documentGroups}
          onShare={(groupId, permissionLevel) =>
            shareWithGroup.mutate({ groupId, permissionLevel })
          }
          onUpdatePermission={(groupId, permissionLevel) =>
            updateGroupPermission.mutate({ groupId, permissionLevel })
          }
          onRemove={(groupId) => unshareFromGroup.mutate(groupId)}
          isSharing={shareWithGroup.isPending}
        />

        {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}

        <CollaboratorList
          collaborators={collaborators}
          onUpdatePermission={(userId, permissionLevel) =>
            updatePermission.mutate({ userId, permissionLevel })
          }
          onRevoke={(userId) => revokeAccess.mutate(userId)}
        />
      </DialogContent>
    </Dialog>
  );
}
