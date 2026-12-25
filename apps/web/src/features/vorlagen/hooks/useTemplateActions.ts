import { instantiateUserTemplate } from '@gruenerator/shared';
import { useCallback, useState } from 'react';
import {
  HiExternalLink,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlinePencil,
  HiOutlineShare,
  HiOutlineTrash,
} from 'react-icons/hi';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { isCanvasEditorType, isGrueneratorType, type Template } from '../types';

import { useGrueneratorVorlage } from './useGrueneratorVorlage';

import { useUserTemplates } from '@/features/profile/hooks/useProfileData';
import { useTrashUndoToast } from '@/features/trash/trashUndoToast';

export interface TemplateAction {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  danger?: boolean;
}

interface UseTemplateActionsArgs {
  onEdit: (template: Template) => void;
  /** Opens the Gruppen-/Link-Freigabe. Omitted where no share dialog is mounted. */
  onShare?: (template: Template) => void;
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const externalUrl = (t: Template): string | undefined =>
  t.content_data?.originalUrl || t.external_url || undefined;

/**
 * "Out of the user's private shelf" — either already in the gallery or waiting
 * for review. Both are undone by the same action, so a rejected template reads
 * as private again and offers a fresh submission.
 */
const isPublicOrPending = (t: Template): boolean =>
  t.is_private === false && t.status !== 'rejected';

export const useTemplateActions = ({ onEdit, onShare }: UseTemplateActionsArgs) => {
  const navigate = useNavigate();
  const { query, deleteTemplate, updateTemplateVisibility, updateTemplate } = useUserTemplates({
    isActive: true,
  });
  const { openVorlage } = useGrueneratorVorlage();
  const showTrashUndo = useTrashUndoToast();
  // Guards the async open of a canvas-editor template against double-clicks.
  const [openingId, setOpeningId] = useState<string | null>(null);

  const openTemplate = useCallback(
    async (t: Template): Promise<void> => {
      if (isGrueneratorType(t)) {
        await openVorlage({ id: t.id, content_data: t.content_data });
        return;
      }
      if (isCanvasEditorType(t)) {
        if (openingId) return;
        setOpeningId(t.id);
        try {
          const result = await instantiateUserTemplate({
            templateId: String(t.id),
            title: t.title,
          });
          void navigate(
            result.subtype === 'boards'
              ? `/boards/${result.documentId}`
              : `/office/${result.documentId}`
          );
        } catch (e) {
          toast.error('Vorlage konnte nicht geöffnet werden: ' + errText(e));
        } finally {
          setOpeningId(null);
        }
        return;
      }
      const url = externalUrl(t);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },
    [navigate, openingId, openVorlage]
  );

  const toggleVisibility = useCallback(
    async (t: Template): Promise<void> => {
      // The action undoes the current state: a public/pending template goes
      // private, a private one gets submitted. Same predicate as the label —
      // negating it here would make every button do the opposite of what it says.
      const newIsPrivate = isPublicOrPending(t);
      try {
        await updateTemplateVisibility(t.id, newIsPrivate);
        toast.success(
          newIsPrivate
            ? 'Vorlage ist jetzt privat.'
            : t.status === 'published'
              ? 'Vorlage ist veröffentlicht.'
              : 'Vorlage wurde zur Prüfung eingereicht.'
        );
      } catch (e) {
        toast.error('Fehler beim Ändern der Sichtbarkeit: ' + errText(e));
      }
    },
    [updateTemplateVisibility]
  );

  const remove = useCallback(
    async (t: Template): Promise<void> => {
      try {
        await deleteTemplate(t.id);
        showTrashUndo({ kind: 'user_template', id: t.id, title: t.title });
      } catch (e) {
        toast.error('Fehler beim Löschen: ' + errText(e));
      }
    },
    [deleteTemplate, showTrashUndo]
  );

  const getActions = useCallback(
    (t: Template): TemplateAction[] => {
      const actions: TemplateAction[] = [
        { label: 'Bearbeiten', icon: HiOutlinePencil, onClick: () => onEdit(t) },
      ];
      if (isGrueneratorType(t) || isCanvasEditorType(t) || externalUrl(t)) {
        actions.push({
          label: isGrueneratorType(t) ? 'Verwenden' : 'Öffnen',
          icon: HiExternalLink,
          onClick: () => void openTemplate(t),
        });
      }
      // Sharing and the gallery are separate acts: this one is immediate and
      // needs nobody's approval, the one below waits for a review. Only
      // Grünerator-Vorlagen have a snapshot canvas to hang a link on.
      if (onShare && isGrueneratorType(t)) {
        actions.push({
          label: 'Teilen',
          icon: HiOutlineShare,
          onClick: () => onShare(t),
        });
      }
      actions.push({
        label: isPublicOrPending(t) ? 'Privat machen' : 'Zur Galerie einreichen',
        icon: isPublicOrPending(t) ? HiOutlineEyeOff : HiOutlineEye,
        onClick: () => void toggleVisibility(t),
      });
      actions.push({
        label: 'Löschen',
        icon: HiOutlineTrash,
        onClick: () => void remove(t),
        danger: true,
      });
      return actions;
    },
    [onEdit, onShare, openTemplate, toggleVisibility, remove]
  );

  return { query, openTemplate, getActions, updateTemplate };
};
