import { type SiteFormLabel } from '@gruenerator/contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@gruenerator/ui';
import { type RefObject } from 'react';

/** Why an editor or viewer has no publish button. */
export const PUBLISH_ADMINS_ONLY = 'Veröffentlichen können nur Admins.';

interface ConfirmAlertProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'default' | 'destructive';
  onConfirm: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function ConfirmAlert({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  variant = 'destructive',
  onConfirm,
  returnFocusRef,
}: ConfirmAlertProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(e) => {
          // The menu item that opened this is unmounted; Radix would drop focus on <body>.
          const target = returnFocusRef?.current;
          if (target?.isConnected) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction variant={variant} onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function UnpublishSiteDialog({
  open,
  onOpenChange,
  onConfirm,
  returnFocusRef,
  label,
}: DeleteSiteDialogProps) {
  return (
    <ConfirmAlert
      open={open}
      onOpenChange={onOpenChange}
      title={`${label} offline nehmen?`}
      description={`Die ${label} ist dann nicht mehr öffentlich erreichbar. Dein Entwurf bleibt erhalten.`}
      confirmLabel="Offline nehmen"
      variant="default"
      onConfirm={onConfirm}
      returnFocusRef={returnFocusRef}
    />
  );
}

interface DeleteSiteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** What the page is called: a Website, or by its form. */
  label: SiteFormLabel;
}

export function DeleteSiteDialog({
  open,
  onOpenChange,
  onConfirm,
  returnFocusRef,
  label,
}: DeleteSiteDialogProps) {
  return (
    <ConfirmAlert
      open={open}
      onOpenChange={onOpenChange}
      title={`${label} löschen?`}
      description={`Die ${label} ist sofort offline und liegt 30 Tage im Papierkorb.`}
      confirmLabel="Löschen"
      onConfirm={onConfirm}
      returnFocusRef={returnFocusRef}
    />
  );
}
