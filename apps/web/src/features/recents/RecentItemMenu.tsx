import { MORE_TRIGGER_CLASS, RenameDialog } from '@gruenerator/chat';
import { type RecentItem } from '@gruenerator/contracts';
import {
  canRenameRecent,
  deleteRecent,
  LinkedArticleError,
  renameRecent,
} from '@gruenerator/shared/media-library';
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
import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { MoreVertical, Pencil, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { productPath } from '../../config/product';
import { BOARDS_QUERY_KEY } from '../../hooks/useBoardsTyped';
import { requestArtifactShare } from '../chat/ArtifactShareBridge';
import { LinkedArticleDialog } from '../docs/LinkedArticleDialog';
import { OwnNotebookActions } from '../notebook/wissen/OwnNotebookMenu';
import { useOpenReelStore } from '../subtitler/openReelStore';
import { invalidateAfterTrashChange } from '../trash/invalidateAfterTrashChange';
import { useTrashUndoToast } from '../trash/trashUndoToast';

/** The queries an open editor and the lists outside `['content']` read the title from. */
function titleQueries({ kind, id }: RecentItem): readonly QueryKey[] {
  switch (kind) {
    case 'doc':
      return [
        ['document', id],
        ['documents', 'list'],
        // The title of a blog article is the document's.
        ['sites', 'blog'],
      ];
    case 'board':
      return [BOARDS_QUERY_KEY];
    case 'sharepic':
      return [['canvas', id]];
    default:
      return [];
  }
}

/** Whether the page shows this item. The address alone does not tell for videos. */
function isOpen(item: RecentItem, pathname: string): boolean {
  if (item.kind !== 'video') return pathname === item.href;
  if (item.subtype === 'reel') return useOpenReelStore.getState().projectId === item.id;
  // A rename changes the name in the slug, not its suffix.
  const suffix = extractSlugSuffix(item.href);
  return (
    suffix !== null &&
    pathname.startsWith('/studio/videoeditor/') &&
    extractSlugSuffix(pathname) === suffix
  );
}

/**
 * „Mehr Optionen" of a row under „Zuletzt" that is not a chat, with the actions
 * its format already has elsewhere. Mounted by the first press on the button
 * (`renderRecentMenu` in the chat config), so it starts open.
 */
export function RecentItemMenu({ item }: { item: RecentItem }) {
  const [renaming, setRenaming] = useState(false);
  const [refusal, setRefusal] = useState<LinkedArticleError | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const showTrashUndo = useTrashUndoToast();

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
    try {
      if (!(await deleteRecent(item))) throw new Error('delete failed');
    } catch (error) {
      if (error instanceof LinkedArticleError) setRefusal(error);
      else toast.error(`„${item.title}“ konnte nicht gelöscht werden.`);
      return;
    }
    // Its editor would keep saving into a trashed document.
    if (isOpen(item, pathname)) void navigate(productPath('/workplace'));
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
      {refusal && <LinkedArticleDialog refusal={refusal} onClose={() => setRefusal(null)} />}
      {renaming && (
        <RenameDialog
          heading="Umbenennen"
          fieldLabel="Titel"
          initialTitle={item.title}
          open
          onOpenChange={setRenaming}
          onRename={async (title) => {
            if (!(await renameRecent(item, title))) throw new Error('rename failed');
            for (const queryKey of titleQueries(item)) {
              void queryClient.invalidateQueries({ queryKey });
            }
            await queryClient.invalidateQueries({ queryKey: ['content'] });
          }}
        />
      )}
    </ConfirmDialogProvider>
  );
}
