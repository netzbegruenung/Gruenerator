import { canShareIntoGroup, useUserGroups } from '@gruenerator/shared/groups';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
  toast,
} from '@gruenerator/ui';
import {
  generateDisplayName,
  useLinkGroupShares,
  useShareLinkWithGroup,
  useUnshareLinkFromGroup,
  type ShareLink,
} from '@gruenerator/wolke';
import { useId, useState } from 'react';

import { errorText, projectCount } from './wolkeFolder';

interface WolkeShareDialogProps {
  link: ShareLink;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

interface ProjectOption {
  id: string;
  name: string;
  members?: number;
}

/** Projekte auswählen; geteilt und zurückgenommen wird erst mit „Speichern". */
const WolkeShareDialog = ({ link, onClose, onCloseAutoFocus }: WolkeShareDialogProps) => {
  const id = useId();
  const groups = useUserGroups();
  const shares = useLinkGroupShares(link.id);
  const share = useShareLinkWithGroup(link.id);
  const unshare = useUnshareLinkFromGroup(link.id);
  // `null`: noch nichts angeklickt, dann gilt der gespeicherte Stand.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [saving, setSaving] = useState(false);

  const shared = new Set((shares.data ?? []).map((entry) => entry.groupId));
  const selected = picked ?? shared;
  const projects: ProjectOption[] = (groups.data ?? [])
    .filter((group) => shared.has(group.id) || canShareIntoGroup(group))
    .map((group) => ({ id: group.id, name: group.name, members: group.member_count }));
  // Geteilt, aber nicht mehr in der eigenen Projektliste: muss sich zurücknehmen lassen.
  for (const entry of shares.data ?? []) {
    if (!projects.some((project) => project.id === entry.groupId)) {
      projects.push({ id: entry.groupId, name: entry.groupName });
    }
  }

  const toggle = (projectId: string) => {
    const next = new Set(selected);
    if (!next.delete(projectId)) next.add(projectId);
    setPicked(next);
  };

  const save = async () => {
    setSaving(true);
    try {
      for (const projectId of selected) {
        if (!shared.has(projectId)) await share.mutateAsync(projectId);
      }
      for (const projectId of shared) {
        if (!selected.has(projectId)) await unshare.mutateAsync(projectId);
      }
      toast.success(
        selected.size > 0 ? `Geteilt mit ${projectCount(selected.size)}` : 'Nicht mehr geteilt'
      );
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const loading = groups.isPending || shares.isPending;
  const failed = groups.isError || shares.isError;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex flex-col rounded-2xl text-[15px] sm:max-w-[460px]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="gap-1 text-left">
          <DialogTitle className="font-[Raleway] text-xl font-semibold text-foreground-heading">
            Mit Projekten teilen
          </DialogTitle>
          <DialogDescription className="text-[15px] [overflow-wrap:anywhere]">
            {generateDisplayName(link)}
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div role="status" aria-label="Projekte werden geladen" className="flex flex-col gap-3">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        )}
        {!loading && failed && (
          <p role="alert" className="m-0">
            Deine Projekte konnten nicht geladen werden.{' '}
            <button
              type="button"
              className="min-h-10 text-primary-600 underline underline-offset-2 dark:text-primary-400"
              onClick={() => {
                void groups.refetch();
                void shares.refetch();
              }}
            >
              Erneut versuchen
            </button>
          </p>
        )}
        {!loading && !failed && projects.length === 0 && (
          <p className="m-0 text-muted-foreground">
            Du bist noch in keinem Projekt. Leg eins an, dann kannst du den Ordner dort teilen.
          </p>
        )}
        {!loading && !failed && projects.length > 0 && (
          <>
            <ul
              aria-label="Projekte"
              className="m-0 max-h-[45dvh] list-none divide-y divide-grey-200 overflow-y-auto border-y border-grey-200 p-0 dark:divide-grey-800 dark:border-grey-800"
            >
              {projects.map((project) => (
                <li key={project.id}>
                  <label
                    htmlFor={`${id}-${project.id}`}
                    className="flex min-h-[52px] cursor-pointer items-center gap-3 px-1 hover:bg-hover-alt"
                  >
                    <Checkbox
                      id={`${id}-${project.id}`}
                      checked={selected.has(project.id)}
                      onCheckedChange={() => toggle(project.id)}
                    />
                    <span className="min-w-0 flex-1 truncate">{project.name}</span>
                    {project.members != null && (
                      <span className="shrink-0 text-sm text-muted-foreground">
                        {project.members} {project.members === 1 ? 'Person' : 'Personen'}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
            <p className="m-0 text-sm text-muted-foreground">
              Alle im Projekt sehen die Dateien und den Freigabe-Link. Der Grünerator darf dort nur
              lesen{link.write_enabled ? ', ablegen kann er nur in deinen eigenen Chats' : ''}.
            </p>
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="brand-ghost"
            size="brand-sm"
            className="pointer-coarse:h-11"
            onClick={onClose}
          >
            Abbrechen
          </Button>
          <Button
            type="button"
            variant="brand"
            size="brand-sm"
            className="pointer-coarse:h-11"
            disabled={loading || failed || saving || projects.length === 0}
            onClick={() => void save()}
          >
            Speichern
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WolkeShareDialog;
