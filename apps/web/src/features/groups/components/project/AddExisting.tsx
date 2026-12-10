import { type GroupFeedItem, addableKey, sharedContentKeys } from '@gruenerator/shared/groups';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Sheet,
  SheetContent,
  SheetTitle,
  useIsMobile,
} from '@gruenerator/ui';
import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { AddExistingPicker, type PickerItem } from '../AddExistingPicker';
import { ShareNoteDialog } from '../ShareNoteDialog';

/**
 * Wie „Vorhandenes hinzufügen" aufgeht: am Hinzufügen-Knopf verankert (`menu`,
 * teilt sofort), aus dem „+" bei Dateien und Notebooks als Dialog (`dialog`,
 * teilt sofort), aus dem Feed-Composer ebenfalls als Dialog (`composer`, wählt
 * nur aus; der Composer teilt beim Posten). Auf dem Handy kommen alle als Sheet.
 */
type PickerMode = 'menu' | 'dialog' | 'composer';

/** Ein Hook der Seite selbst, darum ohne `useProject()`: er läuft oberhalb ihres Providers. */
export function useAddExisting({
  groupId,
  currentUserId,
  items,
  writeDocuments,
  refetch,
}: {
  groupId: string;
  currentUserId: string | null;
  items: GroupFeedItem[];
  /** Team-Projekte: geteilte Docs dürfen Mitglieder bearbeiten. */
  writeDocuments: boolean;
  refetch: (() => void) | undefined;
}) {
  const isMobile = useIsMobile();
  const [mode, setMode] = useState<PickerMode | null>(null);
  // Wohin die Auswahl aus dem Composer-Dialog zurückgeht.
  const composerPick = useRef<((items: PickerItem[]) => void) | null>(null);
  // Die gerade hinzugefügte Freigabe, zu der „Notiz schreiben" eine Notiz setzt.
  const [noteKey, setNoteKey] = useState<string | null>(null);
  const sharedKeys = useMemo(() => sharedContentKeys(items), [items]);

  const close = useCallback(() => setMode(null), []);
  const openForComposer = useCallback((onPicked: (picked: PickerItem[]) => void) => {
    composerPick.current = onPicked;
    setMode('composer');
  }, []);

  const handleAdded = useCallback(
    (added: PickerItem[], done: boolean) => {
      refetch?.();
      if (!done) return;
      setMode(null);
      const [only] = added;
      if (added.length === 1 && only) {
        // 8 s statt der 4 s von sonner: genug Zeit, die Aktion zu lesen und zu treffen.
        toast('Zum Projekt hinzugefügt', {
          duration: 8000,
          action: { label: 'Notiz schreiben', onClick: () => setNoteKey(addableKey(only)) },
        });
      } else {
        toast(
          added.length === 1 ? 'Zum Projekt hinzugefügt' : `${added.length} Inhalte hinzugefügt`
        );
      }
    },
    [refetch]
  );

  const content = (
    <AddExistingPicker
      groupId={groupId}
      sharedKeys={sharedKeys}
      currentUserId={currentUserId}
      writeDocuments={writeDocuments}
      onAdded={handleAdded}
      onPick={
        mode === 'composer'
          ? (picked) => {
              composerPick.current?.(picked);
              setMode(null);
            }
          : undefined
      }
    />
  );

  const noteShareId = noteKey
    ? (items.find((i) => i.key === noteKey)?.share?.shareId ?? null)
    : null;

  /** Dialog und Sheet; das Popover am Kopf-Knopf rendert der Kopf selbst mit `content`. */
  const overlays = (
    <>
      <Dialog
        open={(mode === 'composer' || mode === 'dialog') && !isMobile}
        onOpenChange={(open) => !open && close()}
      >
        <DialogContent
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0 sm:max-w-[500px]"
        >
          <DialogTitle className="sr-only">Vorhandenes hinzufügen</DialogTitle>
          {content}
        </DialogContent>
      </Dialog>
      <Sheet open={mode !== null && isMobile} onOpenChange={(open) => !open && close()}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          // Kein Autofokus: sonst schiebt die Tastatur die Liste weg, bevor man sie sieht.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)] outline-none"
        >
          <SheetTitle className="sr-only">Vorhandenes hinzufügen</SheetTitle>
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-grey-300 dark:bg-grey-600" />
          {content}
        </SheetContent>
      </Sheet>
      {noteKey && (
        <ShareNoteDialog groupId={groupId} shareId={noteShareId} onClose={() => setNoteKey(null)} />
      )}
    </>
  );

  return {
    /** Popover am Kopf-Knopf offen (nur breit; schmal kommt das Sheet). */
    menuOpen: mode === 'menu' && !isMobile,
    openMenu: () => setMode('menu'),
    openDialog: () => setMode('dialog'),
    openForComposer,
    close,
    content,
    overlays,
  };
}
