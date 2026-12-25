import { type CanvasDocument, type SharepicFormat } from '@gruenerator/contracts';
import { downloadBlob } from '@gruenerator/shared';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { type MediaItem } from '@gruenerator/shared/media-library';
import { slugifyName } from '@gruenerator/shared/utils';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useState, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { ShareMediaModal } from '../../components/common/ShareMediaModal';
import apiClient from '../../components/utils/apiClient';
import { OfficeShareDialog } from '../docs/OfficeShareDialog';
import { OPEN_CHAT_STATE } from '../image-studio/openTabState';
import { type MediathekEntry } from '../media-library/hooks/useMediathek';
import { mediaTitle } from '../media-library/mediaFormat';
import { videoFileFromShare } from '../shared-media/GenerateCaptionsButton';
import { RenameDialog } from '../studio-assets/StudioAssetDialogs';
import { type VideoStartState } from '../video/videoStartState';

import { type OfficeDownloadFormat } from './components/OfficeEntryCard';

type DesignEntry = Extract<MediathekEntry, { kind: 'canvas' }>;
type ReelEntry = Extract<MediathekEntry, { kind: 'video' }>;
type LinkedEntry = Exclude<MediathekEntry, { kind: 'media' | 'office' }>;
type ShareableEntry = Exclude<MediathekEntry, { kind: 'media' }>;
type OfficeEntry = Extract<MediathekEntry, { kind: 'office' }>;

// The renderer and the dialogs pull in the canvas editor: loaded on the first click.
const designActions = () => import('../image-studio/designCardActions');
const LazyShareCanvasDialog = lazy(() =>
  import('../image-studio/components/ShareCanvasDialog').then((m) => ({
    default: m.ShareCanvasDialog,
  }))
);
const LazyShareVideoProjectDialog = lazy(() =>
  import('../videoeditor/ShareVideoProjectDialog').then((m) => ({
    default: m.ShareVideoProjectDialog,
  }))
);
const LazyShareBoardDialog = lazy(() =>
  import('../boards/components/ShareBoardDialog').then((m) => ({ default: m.ShareBoardDialog }))
);
const LazySaveAsTemplateDialog = lazy(() =>
  import('../image-studio/components/SaveAsTemplateDialog').then((m) => ({
    default: m.SaveAsTemplateDialog,
  }))
);

const entryTitle = (entry: MediathekEntry) =>
  entry.kind === 'media' ? mediaTitle(entry.item) : entry.title;

/**
 * What the „…" menu of a card in „Deine Inhalte" does beyond open and delete,
 * with the dialogs those actions open. `rename` is the Mediathek's own.
 */
export function useEntryActions({
  rename,
}: {
  rename: (entry: MediathekEntry, title: string) => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [renaming, setRenaming] = useState<MediathekEntry | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [sharing, setSharing] = useState<ShareableEntry | null>(null);
  const [templating, setTemplating] = useState<CanvasDocument | null>(null);

  const handleRename = async (title: string) => {
    if (!renaming) return;
    setRenameBusy(true);
    const ok = await rename(renaming, title).catch(() => false);
    setRenameBusy(false);
    if (ok) setRenaming(null);
    else toast.error('Umbenennen fehlgeschlagen. Bitte versuche es erneut.');
  };
  const renameMedia = useCallback(
    (item: MediaItem) => setRenaming({ kind: 'media', id: item.id, item }),
    []
  );

  const download = useCallback(
    (entry: LinkedEntry) => {
      // A Video-Editor project has no stored export: the editor renders it and hands over the file.
      if (entry.kind === 'videoProject') {
        void navigate(`${entry.href}?export=1`);
        return;
      }
      const run =
        entry.kind === 'canvas'
          ? designActions().then((m) => m.downloadDesign(entry))
          : apiClient
              .get<Blob>(`/subtitler/projects/${entry.id}/subtitled-video`, {
                responseType: 'blob',
              })
              .then((res) => downloadBlob(res.data, `${slugifyName(entry.title, 'reel')}.mp4`));
      toast.promise(run, {
        loading: `„${entry.title}“ wird vorbereitet …`,
        success: 'Download gestartet',
        error: 'Der Download hat nicht geklappt. Bitte versuche es erneut.',
      });
    },
    [navigate]
  );

  // A text document is exported from its live editor, not from the server snapshot
  // (`/api/docs/:id/export/html` lags up to five minutes): the editor takes the order.
  const downloadOffice = useCallback(
    (entry: OfficeEntry, format: OfficeDownloadFormat) =>
      void navigate(`/office/${entry.id}?export=${format}`),
    [navigate]
  );

  // Same call as the board's own „Duplizieren": the copy opens with the structure to seed.
  const duplicateBoard = useCallback(
    (entry: OfficeEntry) => {
      const run = (async () => {
        const client = getContractsClient();
        const result = await client.boards.duplicateBoard({ params: { id: entry.id }, body: {} });
        if (result.status !== 201) throw new ApiError(result.status, 'Duplizieren fehlgeschlagen');
        void client.boardActivity
          .recordBoardActivity({
            params: { boardId: entry.id },
            body: { type: 'board_duplicated' },
          })
          .catch(() => undefined);
        void queryClient.invalidateQueries({ queryKey: ['boards'] });
        void navigate(`/boards/${result.body.board.id}`, {
          state: { generatedStructure: result.body.generatedStructure },
        });
      })();
      toast.promise(run, {
        loading: `Kopie von „${entry.title}“ wird angelegt …`,
        success: 'Kopie angelegt',
        error: 'Duplizieren fehlgeschlagen. Bitte versuche es erneut.',
      });
    },
    [navigate, queryClient]
  );

  const resize = useCallback(
    (entry: DesignEntry, format: SharepicFormat) => {
      const run = designActions()
        .then((m) => m.copyDesignInSize(queryClient, entry, format))
        .then((copy) => void navigate(`/studio/canvas/${copy.id}`));
      toast.promise(run, {
        loading: 'Kopie in neuer Größe wird angelegt …',
        success: 'Kopie angelegt. Das Original bleibt unverändert.',
        error: 'Die Größe ließ sich nicht ändern. Bitte versuche es erneut.',
      });
    },
    [navigate, queryClient]
  );

  const saveAsTemplate = useCallback(
    (entry: DesignEntry) =>
      void designActions()
        .then((m) => m.loadDesign(queryClient, entry.id))
        .then(setTemplating, () => toast.error('Das Design konnte nicht geladen werden.')),
    [queryClient]
  );

  const editInChat = useCallback(
    (entry: DesignEntry) => void navigate(entry.href, { state: OPEN_CHAT_STATE }),
    [navigate]
  );

  const openInVideoEditor = useCallback(
    (entry: ReelEntry) =>
      void navigate(`/studio/videoeditor?untertitel=${encodeURIComponent(entry.id)}`),
    [navigate]
  );

  const openAsDesign = useCallback(
    (item: MediaItem) => {
      const run = designActions()
        .then((m) =>
          m.openImageAsDesign(queryClient, { shareToken: item.shareToken, title: mediaTitle(item) })
        )
        .then((canvas) => void navigate(`/studio/canvas/${canvas.id}`));
      toast.promise(run, {
        loading: 'Design wird angelegt …',
        success: 'Design angelegt',
        error: 'Das Design ließ sich nicht anlegen. Bitte versuche es erneut.',
      });
    },
    [navigate, queryClient]
  );

  const openMediaInVideoEditor = useCallback(
    (item: MediaItem) =>
      void navigate(`/studio/videoeditor?mediathek=${encodeURIComponent(item.id)}`),
    [navigate]
  );

  const subtitle = useCallback(
    (item: MediaItem) => {
      const run = videoFileFromShare(item.shareToken, item.title).then((file) => {
        const state: VideoStartState = { videoStartFiles: [file] };
        void navigate('/studio/video', { state });
      });
      toast.promise(run, {
        loading: 'Video wird geladen …',
        success: 'Video geladen',
        error: 'Das Video konnte nicht geladen werden. Bitte versuche es erneut.',
      });
    },
    [navigate]
  );

  const dialogs: JSX.Element = (
    <>
      {renaming && (
        <RenameDialog
          item={{ title: entryTitle(renaming) }}
          busy={renameBusy}
          onClose={() => setRenaming(null)}
          onSave={(title) => void handleRename(title)}
        />
      )}

      {sharing?.kind === 'office' && sharing.document_subtype !== 'boards' && (
        <OfficeShareDialog
          target={{
            id: sharing.id,
            title: sharing.title,
            documentSubtype: sharing.document_subtype,
          }}
          onClose={() => setSharing(null)}
        />
      )}

      {sharing?.kind === 'video' && (
        <ShareMediaModal
          isOpen
          onClose={() => setSharing(null)}
          mediaType="video"
          projectId={sharing.id}
          defaultTitle={sharing.title}
        />
      )}

      <Suspense fallback={null}>
        {sharing?.kind === 'canvas' && (
          <LazyShareCanvasDialog
            canvasId={sharing.id}
            open
            onOpenChange={(open) => !open && setSharing(null)}
          />
        )}
        {sharing?.kind === 'office' && sharing.document_subtype === 'boards' && (
          <LazyShareBoardDialog
            boardId={sharing.id}
            open
            onOpenChange={(open) => !open && setSharing(null)}
          />
        )}
        {sharing?.kind === 'videoProject' && (
          <LazyShareVideoProjectDialog
            projectId={sharing.id}
            href={sharing.href}
            open
            onOpenChange={(open) => !open && setSharing(null)}
          />
        )}
        {templating && (
          <LazySaveAsTemplateDialog
            canvasId={templating.id}
            open
            onOpenChange={(open) => !open && setTemplating(null)}
            canvasType={templating.template_type}
            initialState={templating.initial_state}
            {...(templating.format ? { formatId: templating.format } : {})}
            defaultTitle={templating.title}
          />
        )}
      </Suspense>
    </>
  );

  return {
    dialogs,
    startRename: setRenaming,
    renameMedia,
    share: setSharing,
    download,
    downloadOffice,
    duplicateBoard,
    resize,
    saveAsTemplate,
    editInChat,
    openInVideoEditor,
    openAsDesign,
    openMediaInVideoEditor,
    subtitle,
  };
}
