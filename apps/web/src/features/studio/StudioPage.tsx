import { type MediaItem } from '@gruenerator/shared/media-library';
import { Button } from '@gruenerator/ui';
import { useCallback, useRef, useState, type DragEvent, type JSX } from 'react';
import { HiArrowUpTray } from 'react-icons/hi2';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import {
  GalleryEmptyState,
  GalleryGrid,
  GallerySkeleton,
  useGridSize,
} from '../../components/common/Gallery/parts';
import LoginRequired from '../../components/common/LoginRequired/LoginRequired';
import PageContainer from '../../components/common/PageContainer';
import { PageShell } from '../../components/common/PageHero';
import { ShareMediaModal } from '../../components/common/ShareMediaModal';
import { getIcon } from '../../config/icons';
import { useOptimizedAuth } from '../../hooks/useAuth';
import { useGridColumns } from '../../hooks/useGridColumns';
import { SubscribedCollectionSection } from '../marketplace/SubscribedCollectionSection';
import { LinkedEntryCard } from '../media-library/components/LinkedEntryCard';
import { MediaCard } from '../media-library/components/MediaCard';
import { MediaDetailDialog } from '../media-library/components/MediaDetailDialog';
import { MediaToolbar } from '../media-library/components/MediaToolbar';
import { UploadQueueList } from '../media-library/components/UploadQueueList';
import { useMediaDownload } from '../media-library/hooks/useMediaDownload';
import { useMediaLibraryFilters } from '../media-library/hooks/useMediaLibraryFilters';
import { useMediathek, type MediathekEntry } from '../media-library/hooks/useMediathek';
import { useUploadQueue } from '../media-library/hooks/useUploadQueue';
import { mediaTitle } from '../media-library/mediaFormat';
import { useTrashUndoToast } from '../trash/trashUndoToast';
import { CanvaVorlagenRow } from '../vorlagen/components/CanvaVorlagenRow';
import { PopularVorlagenRow } from '../vorlagen/components/PopularVorlagenRow';
import { WorkplaceHero } from '../workplace/components/WorkplaceHero';

import { FormatStrip } from './components/FormatStrip';
import { StudioHero } from './components/StudioHero';
import { VorlagenCategories } from './components/VorlagenCategories';
import { useEntryActions } from './useEntryActions';

import { cn } from '@/utils/cn';

const DUPLICATE_FAILED = 'Duplizieren fehlgeschlagen. Bitte versuche es erneut.';

const canShare = (item: MediaItem) => item.mediaType !== 'audio';

/** Counts enter/leave pairs, so moving over child tiles does not flicker the drop hint. */
function useFileDrop(onFiles: (files: FileList) => void) {
  const depth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

  return {
    isDragging,
    dropProps: {
      onDragEnter: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setIsDragging(true);
      },
      onDragOver: (e: DragEvent) => {
        if (hasFiles(e)) e.preventDefault();
      },
      onDragLeave: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setIsDragging(false);
      },
      onDrop: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setIsDragging(false);
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      },
    },
  };
}

/** „Deine Inhalte" opens on two rows; „Mehr anzeigen" shows the rest. */
const COLLAPSED_ROWS = 2;

const StickerIcon = getIcon('navigation', 'sticker')!;

function Studio(): JSX.Element {
  const navigate = useNavigate();
  const filters = useMediaLibraryFilters();
  const {
    entries,
    hasMore,
    isLoading,
    isFetchingNextPage,
    error,
    loadMore,
    remove,
    update,
    duplicate,
    rename,
  } = useMediathek({
    typ: filters.type,
    search: filters.search,
    sort: filters.sort,
    format: filters.format,
  });

  const [gridSize, toggleGridSize] = useGridSize('mediathek-grid-size');
  const { queue, progress, enqueue, dismiss } = useUploadQueue();
  const { isDragging, dropProps } = useFileDrop(enqueue);
  const download = useMediaDownload();
  const showTrashUndo = useTrashUndoToast();

  const [openId, setOpenId] = useState<string | null>(null);
  const [sharing, setSharing] = useState<MediaItem | null>(null);
  const openItem =
    entries.flatMap((entry) =>
      entry.kind === 'media' && entry.id === openId ? [entry.item] : []
    )[0] ?? null;

  // DELETE /api/media/:id takes the row id; the trash addresses a share by its token.
  const handleDeleteEntry = useCallback(
    async (entry: MediathekEntry) => {
      if (!(await remove(entry))) return;
      if (entry.kind === 'media') {
        setOpenId((current) => (current === entry.id ? null : current));
        showTrashUndo({ kind: 'shared_media', id: entry.item.shareToken, title: entry.item.title });
      } else {
        showTrashUndo({
          kind: entry.kind === 'video' ? 'subtitler_project' : 'collaborative_document',
          id: entry.id,
          title: entry.title,
        });
      }
    },
    [remove, showTrashUndo]
  );
  const handleDelete = useCallback(
    (item: MediaItem) => handleDeleteEntry({ kind: 'media', id: item.id, item }),
    [handleDeleteEntry]
  );
  const handleOpenLinked = useCallback(
    (entry: Exclude<MediathekEntry, { kind: 'media' }>) => void navigate(entry.href),
    [navigate]
  );
  const handleDeleteLinked = useCallback(
    (entry: Exclude<MediathekEntry, { kind: 'media' }>) => void handleDeleteEntry(entry),
    [handleDeleteEntry]
  );

  const actions = useEntryActions({ rename });
  const handleDuplicate = useCallback(
    (entry: Exclude<MediathekEntry, { kind: 'media' }>) =>
      void duplicate(entry).then(
        (ok) =>
          ok ? toast.success(`Kopie von „${entry.title}“ angelegt`) : toast.error(DUPLICATE_FAILED),
        () => toast.error(DUPLICATE_FAILED)
      ),
    [duplicate]
  );
  const handleOpen = useCallback((item: MediaItem) => setOpenId(item.id), []);
  const handleShare = useCallback((item: MediaItem) => {
    setOpenId(null);
    setSharing(item);
  }, []);
  const handleDeleteCard = useCallback(
    (item: MediaItem) => void handleDelete(item),
    [handleDelete]
  );
  const handleDownload = useCallback((item: MediaItem) => void download(item), [download]);

  const settled = !isLoading;
  // The grid's own element: the hook reads its columns (keyed by size, so a size switch re-measures).
  const [gridEl, setGridEl] = useState<HTMLElement | null>(null);
  const columns = useGridColumns(gridEl);
  const gridWrapperRef = useCallback(
    (el: HTMLDivElement | null) => setGridEl((el?.firstElementChild as HTMLElement | null) ?? null),
    []
  );
  const [expanded, setExpanded] = useState(false);
  const collapsed = !expanded && columns > 0;
  const shown = collapsed ? entries.slice(0, columns * COLLAPSED_ROWS) : entries;
  const canExpand = collapsed && (entries.length > shown.length || hasMore);

  return (
    <PageContainer noPadTop className="max-w-none">
      <div className="relative flex flex-col gap-lg" {...dropProps}>
        <StudioHero search={filters.searchInput} onSearch={filters.setSearchInput} />

        <FormatStrip />

        <SubscribedCollectionSection show="assets" />

        <UploadQueueList queue={queue} progress={progress} onDismiss={dismiss} />

        <section aria-labelledby="studio-inhalte" className="flex flex-col gap-md">
          <div className="mt-md flex flex-wrap items-center justify-between gap-x-lg gap-y-sm">
            <h2 id="studio-inhalte" className="text-xl font-semibold text-foreground-heading">
              Deine Inhalte
            </h2>
            <div className="flex items-center gap-1 text-grey-500">
              <MediaToolbar
                filters={filters}
                gridSize={gridSize}
                onToggleGridSize={toggleGridSize}
              />
              <Button asChild variant="ghost" size="icon" className="touch-target">
                <Link
                  to="/studio/sticker"
                  aria-label="Sticker & Hintergründe"
                  title="Sticker & Hintergründe"
                >
                  <StickerIcon aria-hidden className="size-[18px]" />
                </Link>
              </Button>
            </div>
          </div>

          {error ? (
            <p className="text-center text-error">{error}</p>
          ) : (
            <>
              <div key={gridSize} ref={gridWrapperRef}>
                <GalleryGrid
                  size={gridSize}
                  // Two columns on a phone, three on a tablet: the shared small grid's
                  // 165 / 230 px minimums leave one and two there.
                  className={
                    gridSize === 'small'
                      ? 'max-lg:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] max-md:grid-cols-[repeat(auto-fill,minmax(140px,1fr))]'
                      : undefined
                  }
                >
                  {!settled && entries.length === 0 ? (
                    <GallerySkeleton className="aspect-[4/5]" />
                  ) : (
                    shown.map((entry, index) =>
                      entry.kind === 'media' ? (
                        <MediaCard
                          key={`media-${entry.id}`}
                          item={entry.item}
                          index={index}
                          onOpen={handleOpen}
                          onDownload={handleDownload}
                          onShare={canShare(entry.item) ? handleShare : undefined}
                          onDelete={handleDeleteCard}
                          onRename={actions.renameMedia}
                          onOpenAsDesign={actions.openAsDesign}
                          onSubtitle={actions.subtitle}
                          onOpenInVideoEditor={actions.openMediaInVideoEditor}
                        />
                      ) : (
                        <LinkedEntryCard
                          key={`${entry.kind}-${entry.id}`}
                          entry={entry}
                          onOpen={handleOpenLinked}
                          onDelete={handleDeleteLinked}
                          onRename={actions.startRename}
                          onDownload={actions.download}
                          onShare={actions.share}
                          onDuplicate={handleDuplicate}
                          onResize={actions.resize}
                          onSaveAsTemplate={actions.saveAsTemplate}
                          onEditInChat={actions.editInChat}
                          onOpenInVideoEditor={actions.openInVideoEditor}
                        />
                      )
                    )
                  )}
                  {isFetchingNextPage && <GallerySkeleton count={4} className="aspect-[4/5]" />}
                </GalleryGrid>
              </div>

              {settled && entries.length === 0 && (
                <GalleryEmptyState
                  {...(filters.isFiltered
                    ? {
                        title: 'Keine Medien gefunden',
                        hint: 'Versuche einen anderen Suchbegriff oder Filter.',
                        action: (
                          <Button variant="outline" size="sm" onClick={filters.reset}>
                            Alle Medien anzeigen
                          </Button>
                        ),
                      }
                    : {
                        title: 'Noch keine Medien',
                        hint: 'Zieh Bilder oder Videos hierher. Was du im Chat an Sharepics und KI-Bildern erstellst, landet automatisch hier, ebenso Reels und Audios.',
                      })}
                />
              )}

              {canExpand && (
                <Button variant="outline" className="self-center" onClick={() => setExpanded(true)}>
                  Mehr anzeigen
                </Button>
              )}

              {hasMore && !collapsed && (
                <Button
                  variant="outline"
                  className="self-center"
                  onClick={() => void loadMore()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? 'Lädt …' : 'Mehr laden'}
                </Button>
              )}
            </>
          )}
        </section>

        {!filters.search && <VorlagenCategories />}
        {!filters.search && <PopularVorlagenRow />}
        {!filters.search && <CanvaVorlagenRow />}

        {isDragging && (
          <div
            aria-hidden
            className={cn(
              'pointer-events-none absolute -inset-2 z-10 flex flex-col items-center justify-center gap-sm',
              'rounded-2xl border-2 border-dashed border-primary-500 bg-primary-500/10 text-lg font-semibold text-primary-600 dark:text-primary-400'
            )}
          >
            <HiArrowUpTray className="size-10" />
            Dateien hier ablegen
          </div>
        )}
      </div>

      {openItem && (
        <MediaDetailDialog
          item={openItem}
          onClose={() => setOpenId(null)}
          onSave={update}
          onDownload={handleDownload}
          onShare={canShare(openItem) ? handleShare : undefined}
          onDelete={handleDeleteCard}
        />
      )}

      {actions.dialogs}

      {sharing && (
        <ShareMediaModal
          isOpen
          onClose={() => setSharing(null)}
          mediaType={sharing.mediaType === 'video' ? 'video' : 'image'}
          existingShare={{
            shareToken: sharing.shareToken,
            mediaType: sharing.mediaType === 'video' ? 'video' : 'image',
            title: mediaTitle(sharing),
            status: 'ready',
            createdAt: sharing.createdAt,
          }}
        />
      )}
    </PageContainer>
  );
}

const StudioPage = (): JSX.Element => {
  const { isAuthenticated, loading } = useOptimizedAuth();

  if (loading) {
    return (
      <PageContainer noPadTop className="max-w-none">
        <WorkplaceHero title="Was gestaltest du heute?" />
        <GalleryGrid size="small">
          <GallerySkeleton className="aspect-[4/5]" />
        </GalleryGrid>
      </PageContainer>
    );
  }

  if (!isAuthenticated) {
    return (
      <PageShell>
        <LoginRequired title="Studio" message="Melde dich an, um dein Studio zu öffnen." />
      </PageShell>
    );
  }

  return <Studio />;
};

export default StudioPage;
