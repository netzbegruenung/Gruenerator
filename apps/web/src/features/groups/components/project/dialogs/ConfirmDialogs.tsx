import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@gruenerator/ui';
import { useNavigate } from 'react-router-dom';

import { useLeaveGroup } from '../../../hooks/useGroups';
import { useProject } from '../ProjectContext';

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Löschen heißt Papierkorb: 30 Tage lang wiederherstellbar. */
export function DeleteProjectDialog({
  open,
  onOpenChange,
  projectName,
  hasOthers,
  isDeleting,
  onConfirm,
}: ConfirmProps & {
  projectName: string | undefined;
  hasOthers: boolean;
  isDeleting: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[24rem]">
        <DialogHeader>
          <DialogTitle>Projekt löschen</DialogTitle>
          <DialogDescription>
            {`${projectName ? `„${projectName}“` : 'Dieses Projekt'} wird ${
              hasOthers ? 'für alle Mitglieder ' : ''
            }in den Papierkorb verschoben und kann 30 Tage lang wiederhergestellt werden.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-xs">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
            disabled={isDeleting}
          >
            Löschen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Verlassen ist eine Mitglieder-Aktion; wer das Projekt angelegt hat, löscht es stattdessen. */
export function LeaveProjectDialog({ open, onOpenChange }: ConfirmProps) {
  const { groupId, onSuccessMessage, onErrorMessage } = useProject();
  const navigate = useNavigate();
  const leaveGroup = useLeaveGroup();
  const leave = () => {
    onOpenChange(false);
    leaveGroup.mutate(groupId, {
      onSuccess: () => {
        onSuccessMessage?.('Projekt verlassen.');
        void navigate('/');
      },
      onError: (err: Error) =>
        onErrorMessage?.(err.message || 'Projekt konnte nicht verlassen werden.'),
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[24rem]">
        <DialogHeader>
          <DialogTitle>Projekt verlassen</DialogTitle>
          <DialogDescription>
            Du verlierst den Zugriff auf alle Inhalte dieses Projekts, auch auf Team-Chats, die du
            begonnen hast: sie bleiben in dem Projekt. Das Projekt selbst und deine privaten Inhalte
            bleiben bestehen. Ein erneuter Beitritt ist nur über eine neue Einladung möglich.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-xs">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button variant="destructive" onClick={leave} disabled={leaveGroup.isPending}>
            Verlassen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
