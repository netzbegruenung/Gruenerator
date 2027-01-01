import { isWorkplaceSectionId, type WorkplaceSectionId } from '@gruenerator/contracts';
import { DocsProvider } from '@gruenerator/docs';
import {
  LinkedArticleError,
  type MediaItem,
  useWorkplaceManifest,
} from '@gruenerator/shared/media-library';
import { Button } from '@gruenerator/ui';
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type JSX,
  type ReactNode,
} from 'react';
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
import { useCanSeeAdminTools, useMayUseTool } from '../../config/adminToolsGate';
import { getIcon } from '../../config/icons';
import { CURRENT_INSTANCE } from '../../config/instance';
import { useCanSeeSites } from '../../config/sitesGate';
import { useOptimizedAuth } from '../../hooks/useAuth';
import { useGridColumns } from '../../hooks/useGridColumns';
import { webAppDocsAdapter } from '../docs/docsAdapter';
import { LinkedArticleDialog } from '../docs/LinkedArticleDialog';
import { SubscribedCollectionSection } from '../marketplace/SubscribedCollectionSection';
import { LinkedEntryCard } from '../media-library/components/LinkedEntryCard';
import { MediaCard } from '../media-library/components/MediaCard';
import { MediaDetailDialog } from '../media-library/components/MediaDetailDialog';
import { MediaToolbar } from '../media-library/components/MediaToolbar';
import { UploadQueueList } from '../media-library/components/UploadQueueList';
import { useMediaDownload } from '../media-library/hooks/useMediaDownload';
import { useMediaLibraryFilters } from '../media-library/hooks/useMediaLibraryFilters';
import {
  useMediathek,
  type EditableEntry,
  type LinkedEntry,
} from '../media-library/hooks/useMediathek';
import { useUploadQueue } from '../media-library/hooks/useUploadQueue';
import { mediaTitle } from '../media-library/mediaFormat';
import { useTrashUndoToast } from '../trash/trashUndoToast';
import { CanvaVorlagenRow } from '../vorlagen/components/CanvaVorlagenRow';
import { PopularVorlagenRow } from '../vorlagen/components/PopularVorlagenRow';
import { WorkplaceHero } from '../workplace/components/WorkplaceHero';

import { FormatPicker } from './components/FormatPicker';
import { OfficeEntryCard } from './components/OfficeEntryCard';
import { VorlagenCategories } from './components/VorlagenCategories';
import { WorkplaceSearchHero } from './components/WorkplaceSearchHero';
import { buildFormatPicker } from './formatGroups';
import { useEntryActions } from './useEntryActions';
import { useWorkplaceActions } from './useWorkplaceActions';

import { cn } from '@/utils/cn';

// The Sites package belongs to few accounts: loaded with the first website or filter.
const SiteLibraryCard = lazy(() => import('../sites/SiteLibraryCard'));
const SiteChatbots = lazy(() => import('../sites/SiteChatbots'));

const DUPLICATE_FAILED = 'Duplizieren fehlgeschlagen. Bitte versuche es erneut.';

const canShare = (item: MediaItem) => item.mediaType !== 'audio';

const isPdf = (file: File) =>
  file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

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

const HERO_TITLE = 'Woran arbeitest du heute?';

function Workplace(): JSX.Element {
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
  const workplace = useWorkplaceActions();
  const canSeeAdminTools = useCanSeeAdminTools();
  const manifest = useWorkplaceManifest({
    instance: CURRENT_INSTANCE,
    isAdmin: canSeeAdminTools,
    hasSites: useCanSeeSites(),
    hasKiSchnitt: useMayUseTool('studio-ki-schnitt'),
  });
  const picker = useMemo(() => buildFormatPicker(manifest.tiles), [manifest.tiles]);
  // A dropped PDF opens in the PDF-Editor, as on the former Office page; the rest goes into the Mediathek.
  const handleDrop = useCallback(
    (files: FileList) => {
      const all = Array.from(files);
      const pdf = all.find(isPdf);
      if (pdf) void workplace.openPdf(pdf);
      enqueue(all.filter((file) => !isPdf(file)));
    },
    [enqueue, workplace]
  );
  const { isDragging, dropProps } = useFileDrop(handleDrop);
  const download = useMediaDownload();
  const showTrashUndo = useTrashUndoToast();

  const [openId, setOpenId] = useState<string | null>(null);
  const [sharing, setSharing] = useState<MediaItem | null>(null);
  const [refusal, setRefusal] = useState<LinkedArticleError | null>(null);
  const openItem =
    entries.flatMap((entry) =>
      entry.kind === 'media' && entry.id === openId ? [entry.item] : []
    )[0] ?? null;

  // DELETE /api/media/:id takes the row id; the trash addresses a share by its token.
  const handleDeleteEntry = useCallback(
    async (entry: EditableEntry) => {
      try {
        if (!(await remove(entry))) return;
      } catch (error) {
        if (!(error instanceof LinkedArticleError)) throw error;
        setRefusal(error);
        return;
      }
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
    (entry: LinkedEntry) => void navigate(entry.href),
    [navigate]
  );
  const handleDeleteLinked = useCallback(
    (entry: LinkedEntry) => void handleDeleteEntry(entry),
    [handleDeleteEntry]
  );

  const actions = useEntryActions({ rename });
  const handleDuplicate = useCallback(
    (entry: LinkedEntry) =>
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
  const handleDeleteOffice = useCallback(
    (entry: EditableEntry) => void handleDeleteEntry(entry),
    [handleDeleteEntry]
  );

  // Enter goes on to the own content: the formats that match stand above it.
  const libraryHeadingRef = useRef<HTMLHeadingElement>(null);
  const handleSearchSubmit = () => {
    if (!filters.searchInput.trim()) return;
    filters.submitSearch();
    libraryHeadingRef.current?.focus();
  };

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

  const library = (
    <>
      <UploadQueueList queue={queue} progress={progress} onDismiss={dismiss} />

      <section aria-labelledby="studio-inhalte" className="flex flex-col gap-md">
        <div className="mt-md flex flex-wrap items-center justify-between gap-x-lg gap-y-sm">
          <h2
            id="studio-inhalte"
            ref={libraryHeadingRef}
            tabIndex={-1}
            className="scroll-mt-md text-lg font-semibold text-foreground-heading outline-none"
          >
            Deine Inhalte
          </h2>
          <div className="flex items-center gap-1 text-grey-500">
            {picker.importTile && (
              // On a phone it stands among the formats above.
              <Button
                variant="outline"
                className="mr-2 text-[13px] max-md:hidden"
                onClick={() => workplace.run('import')}
              >
                <HiArrowUpTray aria-hidden />
                Importieren
              </Button>
            )}
            <MediaToolbar filters={filters} gridSize={gridSize} onToggleGridSize={toggleGridSize} />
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
                    entry.kind === 'office' ? (
                      <OfficeEntryCard
                        key={`office-${entry.id}`}
                        entry={entry}
                        onDelete={handleDeleteOffice}
                        onRename={actions.startRename}
                        onShare={actions.share}
                        onDownload={actions.downloadOffice}
                        onDuplicateBoard={actions.duplicateBoard}
                      />
                    ) : entry.kind === 'media' ? (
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
                    ) : entry.kind === 'site' ? (
                      <Suspense
                        key={`site-${entry.id}`}
                        fallback={<GallerySkeleton count={1} className="aspect-[4/5]" />}
                      >
                        <SiteLibraryCard entry={entry} />
                      </Suspense>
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
                {...(filters.type === 'site' && !filters.searchInput.trim()
                  ? {
                      title: 'Noch keine Website',
                      hint: 'Erstelle eine Website für deine Kandidatur oder dein Projekt.',
                      action: (
                        <Button asChild size="sm">
                          <Link to="/sites/erstellen">Website erstellen</Link>
                        </Button>
                      ),
                    }
                  : filters.isFiltered
                    ? {
                        title: 'Nichts gefunden',
                        hint: 'Versuche einen anderen Suchbegriff oder Filter.',
                        action: (
                          <Button variant="outline" size="sm" onClick={filters.reset}>
                            Alle Inhalte anzeigen
                          </Button>
                        ),
                      }
                    : {
                        title: 'Noch keine Inhalte',
                        hint: 'Leg oben etwas Neues an oder zieh Bilder, Videos oder ein PDF hierher. Was du im Chat an Sharepics, KI-Bildern und Dokumenten erstellst, landet automatisch hier, ebenso Reels und Audios.',
                      })}
              />
            )}

            {canExpand && (
              <Button
                variant="outline"
                className="self-center text-[13px]"
                onClick={() => setExpanded(true)}
              >
                Mehr anzeigen
              </Button>
            )}

            {hasMore && !collapsed && (
              <Button
                variant="outline"
                className="self-center text-[13px]"
                onClick={() => void loadMore()}
                disabled={isFetchingNextPage}
              >
                {isFetchingNextPage ? 'Lädt …' : 'Mehr laden'}
              </Button>
            )}
          </>
        )}

        {filters.type === 'site' && (
          <Suspense fallback={null}>
            <SiteChatbots />
          </Suspense>
        )}
      </section>
    </>
  );

  // In the order the server sends; a section this build does not know is skipped.
  const searching = Boolean(filters.search);
  const sections: Record<WorkplaceSectionId, ReactNode> = {
    formats: (
      <FormatPicker
        model={picker}
        query={filters.searchInput}
        onAction={workplace.run}
        busy={workplace.pdfUploading ? 'pdf' : null}
      />
    ),
    collections: <SubscribedCollectionSection show="assets" />,
    library,
    'vorlagen-categories': searching ? null : <VorlagenCategories />,
    'vorlagen-popular': searching ? null : <PopularVorlagenRow />,
    'vorlagen-canva': searching ? null : <CanvaVorlagenRow />,
  };

  return (
    <PageContainer noPadTop className="max-w-none">
      {/* One size for every section title, also those of the shared Vorlagen rows. */}
      <div className="relative flex flex-col gap-lg [&_h2]:text-lg" {...dropProps}>
        <WorkplaceSearchHero
          title={HERO_TITLE}
          search={filters.searchInput}
          onSearch={filters.setSearchInput}
          onSubmit={handleSearchSubmit}
        />

        {manifest.sections.filter(isWorkplaceSectionId).map((id) => (
          <Fragment key={id}>{sections[id]}</Fragment>
        ))}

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
      {workplace.dialogs}
      {refusal && <LinkedArticleDialog refusal={refusal} onClose={() => setRefusal(null)} />}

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

/**
 * „/workplace": the Workplace, formerly Studio and Office. One picker starts
 * anything (designs, documents, sheets, boards, video), one library lists
 * everything the person made or was given, one field searches it.
 */
const WorkplacePage = (): JSX.Element => {
  const { isAuthenticated, loading } = useOptimizedAuth();

  if (loading) {
    return (
      <PageContainer noPadTop className="max-w-none">
        <WorkplaceHero title={HERO_TITLE} />
        <GalleryGrid size="small">
          <GallerySkeleton className="aspect-[4/5]" />
        </GalleryGrid>
      </PageContainer>
    );
  }

  if (!isAuthenticated) {
    return (
      <PageShell>
        <LoginRequired title="Workplace" message="Melde dich an, um deinen Workplace zu öffnen." />
      </PageShell>
    );
  }

  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <Workplace />
    </DocsProvider>
  );
};

export default WorkplacePage;
