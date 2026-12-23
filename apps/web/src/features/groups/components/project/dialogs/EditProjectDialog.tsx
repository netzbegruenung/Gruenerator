import { type GroupColor } from '@gruenerator/contracts';
import { resolveGroupColor, useUpdateGroupInfo } from '@gruenerator/shared/groups';
import { Button, Dialog, DialogFooter, Input, Label, Textarea } from '@gruenerator/ui';
import { type FormEvent, useId, useRef, useState } from 'react';

import { GroupColorPicker } from '../../GroupColorPicker';
import { useProject } from '../ProjectContext';
import { ProjectImage } from '../ProjectImage';
import { AdvancedSettings, SettingRow } from '../settings/SettingRow';

import { ProjectDialogFrame } from './ProjectDialogFrame';

interface EditProjectDialogProps {
  name: string;
  description: string;
  color: string | null | undefined;
  avatar: {
    url: string | null;
    onUpload: ((file: File) => void) | undefined;
    onDelete: (() => void) | undefined;
    isPending: boolean;
  };
  /** Archivieren oder wiederherstellen; null im System-Projekt. */
  onArchive: (() => void) | null;
  onDelete: (() => void) | null;
  onClose: () => void;
}

/** Wie das Projekt heißt und aussieht. Das Bild speichert sofort, der Rest mit „Speichern". Wird beim Öffnen eingehängt, startet also mit dem Stand. */
export function EditProjectDialog({
  name,
  description,
  color,
  avatar,
  onArchive,
  onDelete,
  onClose,
}: EditProjectDialogProps) {
  const { groupId, isSystem, isArchived, onSuccessMessage, onErrorMessage } = useProject();
  const update = useUpdateGroupInfo(groupId);
  const [nextName, setNextName] = useState(name);
  const [nextDescription, setNextDescription] = useState(description);
  const [nextColor, setNextColor] = useState<GroupColor | null>(() => resolveGroupColor(color));
  const fileRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const descriptionId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!nextName.trim()) return;
    update.mutate(
      {
        name: nextName.trim(),
        description: nextDescription,
        // Das System-Projekt hat keine eigene Farbe.
        ...(!isSystem && { color: nextColor }),
      },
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
      <ProjectDialogFrame
        title="Projekt bearbeiten"
        description="Das sehen alle im Projekt."
        className="sm:max-w-[34rem]"
      >
        <form onSubmit={submit} className="flex flex-col gap-md">
          {avatar.onUpload && (
            <div className="flex items-center gap-md">
              <span className="size-16 shrink-0 text-xl">
                <ProjectImage
                  groupId={groupId}
                  name={name}
                  avatarUrl={avatar.url}
                  pending={avatar.isPending}
                />
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) avatar.onUpload?.(file);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap gap-xs">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={avatar.isPending}
                  onClick={() => fileRef.current?.click()}
                >
                  Bild ändern
                </Button>
                {avatar.url && avatar.onDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={avatar.isPending}
                    onClick={avatar.onDelete}
                  >
                    Bild entfernen
                  </Button>
                )}
              </div>
            </div>
          )}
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
          {!isSystem && (
            <div className="flex flex-col gap-xs">
              <span className="text-sm font-medium">Farbe</span>
              <GroupColorPicker value={nextColor} onChange={setNextColor} />
            </div>
          )}
          {(onArchive || onDelete) && (
            <AdvancedSettings active={[]}>
              {onArchive && (
                <SettingRow
                  title={isArchived ? 'Projekt wiederherstellen' : 'Projekt archivieren'}
                  description="Archivierte Projekte bleiben lesbar, nehmen aber nichts Neues an."
                >
                  {({ labelledby, describedby }) => (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-describedby={`${labelledby} ${describedby ?? ''}`}
                      onClick={onArchive}
                    >
                      {isArchived ? 'Wiederherstellen' : 'Archivieren'}
                    </Button>
                  )}
                </SettingRow>
              )}
              {onDelete && (
                <SettingRow
                  title="Projekt löschen"
                  description="Liegt danach 30 Tage im Papierkorb."
                >
                  {({ labelledby, describedby }) => (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-red-700 dark:text-red-300"
                      aria-describedby={`${labelledby} ${describedby ?? ''}`}
                      onClick={onDelete}
                    >
                      Löschen
                    </Button>
                  )}
                </SettingRow>
              )}
            </AdvancedSettings>
          )}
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
      </ProjectDialogFrame>
    </Dialog>
  );
}
