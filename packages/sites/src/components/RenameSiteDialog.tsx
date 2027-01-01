import { SITE_TITLE_MAX, type SiteFormLabel } from '@gruenerator/contracts';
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
} from '@gruenerator/ui';
import { useId, useState, type FormEvent, type RefObject } from 'react';

/**
 * Asks for a new title. Mounted only while open, so it starts from the current title each time.
 * The public site keeps its title until the next publish; the description says so.
 */
export function RenameSiteDialog({
  label,
  currentTitle,
  onOpenChange,
  onRename,
  returnFocusRef,
}: {
  label: SiteFormLabel;
  currentTitle: string;
  onOpenChange: (open: boolean) => void;
  onRename: (title: string) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const inputId = useId();
  const [title, setTitle] = useState(currentTitle);
  const trimmed = title.trim();
  const unchanged = trimmed === currentTitle.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed || unchanged) return;
    onRename(trimmed);
    onOpenChange(false);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          // The menu item that opened this is unmounted; Radix would drop focus on <body>.
          const target = returnFocusRef?.current;
          if (target?.isConnected) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{label} umbenennen</DialogTitle>
            <DialogDescription>
              Der neue Name gilt sofort im Editor. Öffentlich erscheint er mit dem nächsten
              Veröffentlichen.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>Name der {label}</Label>
            <Input
              id={inputId}
              value={title}
              maxLength={SITE_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={!trimmed || unchanged}>
              Umbenennen
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
