import { GROUP_INSTRUCTIONS_MAX } from '@gruenerator/contracts';
import { useGroupInstructions, useSetGroupInstructions } from '@gruenerator/shared/groups';
import { Button, Dialog, DialogFooter, Textarea } from '@gruenerator/ui';
import { useState } from 'react';
import { PiSlidersHorizontal } from 'react-icons/pi';

import { IS_GRUENERATOR } from '../../../config/product';

import { ProjectDialogFrame } from './project/dialogs/ProjectDialogFrame';
import { ProjectSummaryRow } from './project/widgets/ProjectSummaryRow';
import { PROJECT_CARD_ACTION } from './ProjectCardHeader';

interface ProjectInstructionsCardProps {
  groupId: string;
  isAdmin: boolean;
  onSuccessMessage?: (msg: string) => void;
  onErrorMessage?: (msg: string) => void;
}

/**
 * „Anweisungen": ein Text der Projekt-Admins, der für jeden Chat im Projekt
 * gilt (Ton, Zielgruppe, Schwerpunkt). Mitglieder lesen, Admins bearbeiten.
 * Ohne Text sehen Mitglieder nichts — Admins die Einladung, einen zu schreiben.
 */
export function ProjectInstructionsCard({
  groupId,
  isAdmin,
  onSuccessMessage,
  onErrorMessage,
}: ProjectInstructionsCardProps) {
  const { data: instructions = '' } = useGroupInstructions(groupId);
  const save = useSetGroupInstructions(groupId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');

  if (!instructions && !isAdmin) return null;

  const openDialog = () => {
    setDraft(instructions);
    setOpen(true);
  };

  const submit = () => {
    save.mutate(draft, {
      onSuccess: (saved) => {
        setOpen(false);
        onSuccessMessage?.(saved ? 'Anweisungen gespeichert.' : 'Anweisungen entfernt.');
      },
      onError: (error: Error) =>
        onErrorMessage?.(`Anweisungen nicht gespeichert: ${error.message}`),
    });
  };

  return (
    <>
      <ProjectSummaryRow
        icon={PiSlidersHorizontal}
        title="Anweisungen"
        openLabel="Anweisungen öffnen"
        onOpen={openDialog}
        action={
          <button type="button" onClick={openDialog} className={PROJECT_CARD_ACTION}>
            {isAdmin ? 'Anpassen' : 'Ansehen'}
          </button>
        }
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <ProjectDialogFrame
          title="Anweisungen"
          description={
            isAdmin
              ? 'Gilt für jeden Chat in diesem Projekt und ist für alle Mitglieder sichtbar. Sie steuern Ton und Inhalt, ersetzen aber keine Regeln des Grünerators.'
              : 'Die Admins dieses Projekts haben diese Anweisungen für alle Chats darin hinterlegt.'
          }
          className="sm:max-w-[34rem]"
        >
          {isAdmin ? (
            <>
              <Textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={8}
                maxLength={GROUP_INSTRUCTIONS_MAX}
                aria-label="Anweisungen für Chats in diesem Projekt"
                placeholder={`Zum Beispiel: Schreibe im Du, in kurzen Sätzen, für Neumitglieder${IS_GRUENERATOR ? ' im Ortsverband' : ''}.`}
                disabled={save.isPending}
              />
              <p className="m-0 text-right text-sm text-muted-foreground">
                {draft.length}/{GROUP_INSTRUCTIONS_MAX} Zeichen
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={save.isPending}>
                  Abbrechen
                </Button>
                <Button variant="brand" onClick={submit} disabled={save.isPending}>
                  {save.isPending ? 'Wird gespeichert …' : 'Speichern'}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <p className="m-0 whitespace-pre-wrap text-[15px]">{instructions}</p>
          )}
        </ProjectDialogFrame>
      </Dialog>
    </>
  );
}
