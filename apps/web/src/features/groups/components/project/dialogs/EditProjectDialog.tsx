import { useUpdateGroupInfo } from '@gruenerator/shared/groups';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '@gruenerator/ui';
import { type FormEvent, useId, useState } from 'react';

import { useProject } from '../ProjectContext';

interface EditProjectDialogProps {
  name: string;
  description: string;
  onClose: () => void;
}

/** Name und Beschreibung in einem Schritt. Wird beim Öffnen eingehängt, startet also mit dem Stand. */
export function EditProjectDialog({ name, description, onClose }: EditProjectDialogProps) {
  const { groupId, onSuccessMessage, onErrorMessage } = useProject();
  const update = useUpdateGroupInfo(groupId);
  const [nextName, setNextName] = useState(name);
  const [nextDescription, setNextDescription] = useState(description);
  const nameId = useId();
  const descriptionId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!nextName.trim()) return;
    update.mutate(
      { name: nextName.trim(), description: nextDescription },
      {
        onSuccess: () => {
          onSuccessMessage?.('Projekt gespeichert.');
          onClose();
        },
        onError: (err: Error) =>
          onErrorMessage?.(err.message || 'Projekt konnte nicht gespeichert werden.'),
      }
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[34rem]">
        <form onSubmit={submit} className="flex flex-col gap-md">
          <DialogHeader>
            <DialogTitle>Projekt bearbeiten</DialogTitle>
            <DialogDescription>Name und Beschreibung sehen alle im Projekt.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-xs">
            <Label htmlFor={nameId}>Name</Label>
            <Input
              id={nameId}
              value={nextName}
              onChange={(e) => setNextName(e.target.value)}
              maxLength={100}
              required
            />
          </div>
          <div className="flex flex-col gap-xs">
            <Label htmlFor={descriptionId}>Beschreibung</Label>
            <Textarea
              id={descriptionId}
              value={nextDescription}
              onChange={(e) => setNextDescription(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Abbrechen
            </Button>
            <Button
              type="submit"
              className="bg-primary-600 text-white hover:bg-primary-600/90"
              disabled={!nextName.trim() || update.isPending}
            >
              {update.isPending ? 'Wird gespeichert …' : 'Speichern'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
