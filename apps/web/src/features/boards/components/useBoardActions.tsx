import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';

import { type NativeEditorBarAction, useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { useBoardSubscription } from '../hooks/useBoardSubscription';

import { ShareBoardDialog } from './ShareBoardDialog';

import type { DeckExportFormat } from '../transfer/exportDeck';

export type BoardActionId =
  | 'favourite'
  | 'description'
  | 'duplicate'
  | 'export-deck-json'
  | 'export-deck-csv'
  | 'print'
  | 'watch'
  | 'activity'
  | 'share'
  | 'archive'
  | 'delete';

export interface BoardAction extends NativeEditorBarAction {
  id: BoardActionId;
}

export interface BoardActionsOptions {
  boardId: string;
  title: string;
  isArchived: boolean;
  /** Connection is read-only: only actions a viewer may take (duplicate, activity, export, watch). */
  readOnly?: boolean;
  onDelete: () => void;
  onArchiveToggle: () => void;
  onRename: (title: string) => void;
  onDuplicate?: () => void;
  // Kanban boards only — omitted for whiteboards.
  onOpenActivity?: () => void;
  /** Nextcloud-Deck-Formate; nur Lesen, also auch für Betrachter*innen. */
  onExport?: (format: DeckExportFormat) => void;
  /** Markdown; with `onSaveDescription` the menu offers „Beschreibung …“. */
  description?: string;
  onSaveDescription?: (description: string) => void;
  isFavourite: boolean;
  onToggleFavourite: () => void;
}

/**
 * Everything the board's title menu can do, once: the web header lays the
 * actions out, the app's native bar takes them as its menu. Renaming is not an
 * action: on the web it is the title menu, in the app the native title. There is
 * no separate settings screen any more; each former setting is one entry here.
 */
export function useBoardActions({
  boardId,
  title,
  isArchived,
  readOnly,
  onDelete,
  onArchiveToggle,
  onRename,
  onDuplicate,
  onOpenActivity,
  onExport,
  description,
  onSaveDescription,
  isFavourite,
  onToggleFavourite,
}: BoardActionsOptions): {
  actions: Partial<Record<BoardActionId, BoardAction>>;
  dialogs: ReactNode;
  nativeBar: boolean;
} {
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');

  // Watching is a kanban feature (the activity feed drives it).
  const watchable = Boolean(onOpenActivity);
  const { subscriptionQuery, toggle } = useBoardSubscription(watchable ? boardId : undefined);
  const watching = subscriptionQuery.data?.subscribed ?? false;

  const list: BoardAction[] = [
    ...(onDuplicate ? [{ id: 'duplicate' as const, label: 'Duplizieren', run: onDuplicate }] : []),
    ...(!readOnly && onSaveDescription
      ? [
          {
            id: 'description' as const,
            label: 'Beschreibung …',
            run: () => {
              setDescriptionDraft(description ?? '');
              setDescriptionOpen(true);
            },
          },
        ]
      : []),
    ...(onExport
      ? [
          {
            id: 'export-deck-json' as const,
            label: 'Als Deck-JSON exportieren',
            run: () => onExport('json'),
          },
          {
            id: 'export-deck-csv' as const,
            label: 'Als CSV exportieren',
            run: () => onExport('csv'),
          },
          { id: 'print' as const, label: 'Drucken', run: () => window.print() },
        ]
      : []),
    ...(watchable
      ? [
          {
            id: 'watch' as const,
            label: 'Beobachten',
            checked: watching,
            run: () => {
              if (!toggle.isPending) toggle.mutate(!watching);
            },
          },
        ]
      : []),
    ...(onOpenActivity
      ? [{ id: 'activity' as const, label: 'Aktivität anzeigen', run: onOpenActivity }]
      : []),
    {
      id: 'favourite',
      label: 'Favorit',
      checked: isFavourite,
      run: onToggleFavourite,
    },
    ...(readOnly
      ? []
      : [
          { id: 'share' as const, label: 'Teilen', run: () => setShareOpen(true) },
          {
            id: 'archive' as const,
            label: isArchived ? 'Wiederherstellen' : 'Archivieren',
            run: onArchiveToggle,
          },
          {
            id: 'delete' as const,
            label: 'Löschen',
            run: () => setDeleteConfirmOpen(true),
            destructive: true,
          },
        ]),
  ];

  // In the app the bar is native: rename is its title, share its button, and
  // the rest its menu.
  const share = list.find((action) => action.id === 'share');
  const nativeBar = useNativeEditorBar({
    ownChrome: true,
    title,
    canEdit: !readOnly,
    onRename,
    onShare: share?.run,
    // Same order as the web title menu, flat; a WebView cannot print.
    actions: list.filter((action) => action.id !== 'share' && action.id !== 'print'),
  });

  const actions: Partial<Record<BoardActionId, BoardAction>> = {};
  for (const action of list) actions[action.id] = action;

  const dialogs = (
    <>
      <ShareBoardDialog boardId={boardId} open={shareOpen} onOpenChange={setShareOpen} />

      {onSaveDescription && (
        <Dialog open={descriptionOpen} onOpenChange={setDescriptionOpen}>
          <DialogContent className="sm:max-w-[32rem]">
            <DialogHeader>
              <DialogTitle>Beschreibung</DialogTitle>
              <DialogDescription>Worum geht es in diesem Board? Markdown geht.</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (descriptionDraft !== (description ?? '')) onSaveDescription(descriptionDraft);
                setDescriptionOpen(false);
              }}
            >
              <textarea
                aria-label="Beschreibung"
                value={descriptionDraft}
                onChange={(e) => setDescriptionDraft(e.target.value)}
                rows={6}
                className="w-full resize-y rounded-md border border-grey-200 bg-transparent px-3 py-2 text-base sm:text-sm outline-none focus:border-primary-500 dark:border-grey-700"
              />
              <DialogFooter className="mt-md">
                <Button type="button" variant="outline" onClick={() => setDescriptionOpen(false)}>
                  Abbrechen
                </Button>
                <Button type="submit">Speichern</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Board löschen?</DialogTitle>
            <DialogDescription>
              Dieses Board und alle Karten werden in den Papierkorb verschoben und können 30 Tage
              lang wiederhergestellt werden.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              Abbrechen
            </Button>
            <Button
              variant="outline"
              className="text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950"
              onClick={() => {
                // Where to go after deleting is the page's decision: `BoardPage`
                // navigates once the mutation succeeds, and does it host-aware.
                onDelete();
                setDeleteConfirmOpen(false);
              }}
            >
              Löschen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return { actions, dialogs, nativeBar };
}
