import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@gruenerator/ui';
import { type ComponentProps } from 'react';

import { FieldsSection } from './FieldsSection';

interface BoardFieldsDialogProps extends ComponentProps<typeof FieldsSection> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The board's fields, opened from „Felder …“ in the title menu. */
export function BoardFieldsDialog({ open, onOpenChange, ...fields }: BoardFieldsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[40rem] max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Felder</DialogTitle>
          <DialogDescription>
            Was jede Karte trägt. Systemfelder lassen sich nicht löschen; Auswahlfelder haben
            benannte, farbige Optionen.
          </DialogDescription>
        </DialogHeader>
        <FieldsSection {...fields} />
      </DialogContent>
    </Dialog>
  );
}
