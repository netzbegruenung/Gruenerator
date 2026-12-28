import { MORE_TRIGGER_CLASS, RenameDialog } from '@gruenerator/chat';
import { type RecentItem } from '@gruenerator/contracts';
import { canRenameRecent, deleteRecent, renameRecent } from '@gruenerator/shared/media-library';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  ConfirmDialogProvider,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { MoreVertical, Pencil, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { requestArtifactShare } from '../chat/ArtifactShareBridge';
import { OwnNotebookActions } from '../notebook/wissen/OwnNotebookMenu';
import { invalidateAfterTrashChange } from '../trash/invalidateAfterTrashChange';
import { useTrashUndoToast } from '../trash/trashUndoToast';

/**
 * „Mehr Optionen" of a row under „Zuletzt" that is not a chat, with the actions
 * its format already has elsewhere. Mounted by the first press on the button
 * (`renderRecentMenu` in the chat config), so it starts open.
 */
export function RecentItemMenu({ item }: { item: RecentItem }) {
  const [renaming, setRenaming] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const showTrashUndo = useTrashUndoToast();

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['content'] });

  const share = () => {
    if (item.kind === 'sharepic') {
      requestArtifactShare({ kind: 'canvas', canvasId: item.id, title: item.title });
    } else {
      requestArtifactShare({
        kind: 'document',
        documentId: item.id,
        title: item.title,
        subtype: item.subtype ?? 'docs',
      });
    }
  };

  const remove = async () => {
    const kind = item.subtype === 'reel' ? 'subtitler_project' : 'collaborative_document';
    if (!(await deleteRecent(item).catch(() => false))) {
      toast.error(`„${item.title}“ konnte nicht gelöscht werden.`);
      return;
    }
    // Its editor would keep saving into a trashed document.
    if (pathname === item.href) void navigate('/workplace');
    invalidateAfterTrashChange(queryClient, kind);
    showTrashUndo({ kind, id: item.id, title: item.title });
  };

  return (
    <ConfirmDialogProvider>
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger asChild>
          <button type="button" className={MORE_TRIGGER_CLASS} aria-label="Mehr Optionen">
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {item.kind === 'notebook' ? (
            <OwnNotebookActions
              collection={{
                id: item.id,
                name: item.title,
                slug_suffix: extractSlugSuffix(item.href.split('/').at(-1) ?? ''),
              }}
            />
          ) : (
            <>
              {canRenameRecent(item) && (
                <DropdownMenuItem onSelect={() => setRenaming(true)}>
                  <Pencil />
                  Umbenennen
                </DropdownMenuItem>
              )}
              {item.kind !== 'video' && (
                <DropdownMenuItem onSelect={share}>
                  <Share2 />
                  Teilen
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
                <Trash2 />
                Löschen
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && (
        <RenameDialog
          heading="Umbenennen"
          fieldLabel="Titel"
          initialTitle={item.title}
          open
          onOpenChange={setRenaming}
          onRename={async (title) => {
            if (!(await renameRecent(item, title))) throw new Error('rename failed');
            await refresh();
            // An open editor reads its title from its own query.
            if (item.kind === 'sharepic') {
              void queryClient.invalidateQueries({ queryKey: ['canvas', item.id] });
            }
          }}
        />
      )}
    </ConfirmDialogProvider>
  );
}
