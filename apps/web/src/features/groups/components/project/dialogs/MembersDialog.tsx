import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@gruenerator/ui';

import GroupMembersList from '../../GroupMembersList';
import { useProject } from '../ProjectContext';

interface MembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberCount: number;
  createdBy: string | undefined;
  onlineUserIds: Set<string> | undefined;
}

export function MembersDialog({
  open,
  onOpenChange,
  memberCount,
  createdBy,
  onlineUserIds,
}: MembersDialogProps) {
  const { groupId, isAdmin, currentUserId } = useProject();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-md">
        <DialogHeader>
          <DialogTitle>Mitglieder ({memberCount})</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <GroupMembersList
            groupId={groupId}
            isActive={open}
            hideHeader
            isCurrentUserAdmin={isAdmin}
            currentUserId={currentUserId ?? undefined}
            createdBy={createdBy}
            onlineUserIds={onlineUserIds}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
