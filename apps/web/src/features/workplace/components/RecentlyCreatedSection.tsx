import { docsErrorSchema, type TrashKind } from '@gruenerator/contracts';
import { LinkedArticleError } from '@gruenerator/shared/media-library';
import {
  Button,
  CardActionsMenu,
  cn,
  DropdownMenuItem,
  InteractiveCard,
  interactiveCardControl,
  SectionHeader,
  Skeleton,
  VideoCard,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Share2, Trash2 } from 'lucide-react';

import type React from 'react';

import { memo, useCallback, useId, useState, lazy, Suspense } from 'react';
import { PiStar, PiStarFill } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import {
  BoardPreviewBody,
  PlaceholderBars,
  SlidesPreviewBody,
  TablePreviewBody,
} from '../../../components/common/SchematicPreviews';
import { SharedMediaImage } from '../../../components/common/SharedMediaImage';
import { ShareMediaModal } from '../../../components/common/ShareMediaModal';
import apiClient from '../../../components/utils/apiClient';

// Collaborative docs/boards share via the full link+group ShareModal (same as
// the docs/boards overview cards), not the plain copy-link used for other types.
// The modal reads its API/auth seam from `useDocsAdapter()`, and unlike every
// other ShareModal call site the Workplace page has no DocsProvider above it —
// so the provider is bundled into the lazy chunk right here. It must stay
// *inside* the dynamic import: a static `DocsProvider` import would pull all of
// @gruenerator/docs into the eagerly-loaded workplace chunk.
const LazyShareModal = lazy(() =>
  import('@gruenerator/docs').then((m) => {
    const { DocsProvider, ShareModal } = m;
    const Wrapped = (props: React.ComponentProps<typeof ShareModal>) => (
      <DocsProvider adapter={webAppDocsAdapter}>
        <ShareModal {...props} />
      </DocsProvider>
    );
    Wrapped.displayName = 'WorkplaceShareModal';
    return { default: Wrapped };
  })
);
const LazyShareCanvasDialog = lazy(() =>
  import('../../image-studio/components/ShareCanvasDialog').then((m) => ({
    default: m.ShareCanvasDialog,
  }))
);
import { useBoardsTyped } from '../../../hooks/useBoardsTyped';
import { useGridColumns } from '../../../hooks/useGridColumns';
import useSidebarFavouritesStore, { useIsFavourite } from '../../../stores/sidebarFavouritesStore';
import { formatRelativeDate } from '../../../utils/dateFormatter';
import { downloadBlob } from '../../../utils/downloadFile';
import { parseDocPreview } from '../../../utils/parseDocPreview';
import { parseTablePreview } from '../../../utils/parseTablePreview';
import { resolveApiAssetUrl, shareThumbnailPreviewUrl } from '../../../utils/platform';
import { webAppDocsAdapter } from '../../docs/docsAdapter';
import { LinkedArticleDialog } from '../../docs/LinkedArticleDialog';
import { useCanvasEditorPrefetch } from '../../image-studio/canvasEditorPrefetch';
import { Lightbox } from '../../image-studio/components/Lightbox';
import { profilbildReopenPath } from '../../studio-tools/profilbildHandoff';
import { invalidateAfterTrashChange } from '../../trash/invalidateAfterTrashChange';
import { showTrashUndoToast } from '../../trash/trashUndoToast';
import {
  type RecentItem,
  type RecentItemType,
  useRecentActivity,
} from '../hooks/useRecentActivity';

import { ARBEITEN_GRID } from './arbeitenGrid';

// Shared type vocabulary: the footer meta line names each type in one word so a
// board and a document read as one system. `boardType` disambiguates Kanban vs.
// Whiteboard at render time.
const TYPE_LABELS: Record<RecentItemType, string> = {
  doc: 'Dokument',
  board: 'Board',
  image: 'Bild',
  video: 'Video',
  canvas: 'Sharepic',
};

// Spreadsheet-style docs (legacy 'tabelle' HTML tables and Univer 'sheets')
// arrive as `type: 'doc'` but read as their own category: a table-row preview
// instead of the prose excerpt. Same for reveal 'presentations'.
const isTablePreview = (item: RecentItem): boolean =>
  item.type === 'doc' && (item.documentType === 'tabelle' || item.documentType === 'sheets');

const isSlidesPreview = (item: RecentItem): boolean =>
  item.type === 'doc' && item.documentType === 'presentations';

// Canvas-Folien (Format slide-16-9) kommen als `canvas` mit dem Format in `documentType`.
const isSlideCanvas = (item: RecentItem): boolean =>
  item.type === 'canvas' && item.documentType === 'slide-16-9';

const getTypeLabel = (item: RecentItem): string => {
  if (item.type === 'board' && item.boardType === 'whiteboard') return 'Whiteboard';
  if (isTablePreview(item)) return 'Tabelle';
  if (isSlidesPreview(item) || isSlideCanvas(item)) return 'Präsentation';
  if (item.editor === 'profilbild') return 'Profilbild';
  return TYPE_LABELS[item.type];
};

// The card's meta line carries a small "Umfang" (scope) between the type and the
// time — derived from the same preview data, omitted when we can't cheaply know
// it (e.g. a doc's page count). Slides skip it: the folio count already shows in
// the preview.
const getScope = (item: RecentItem): string | null => {
  if (isTablePreview(item)) {
    const rows = item.content ? parseTablePreview(item.content, 3, 100) : [];
    const cols = rows.reduce((max, row) => Math.max(max, row.length), 0);
    return cols > 0 ? `${cols} Spalten` : null;
  }
  if (item.type === 'board' && item.boardType !== 'whiteboard') {
    const cards = item.preview?.columns?.reduce((sum, col) => sum + col.count, 0) ?? 0;
    return cards > 0 ? `${cards} Karten` : null;
  }
  if (item.type === 'doc' && !isSlidesPreview(item) && !item.content?.trim()) {
    return 'Leer';
  }
  return null;
};

const formatDuration = (seconds?: number): string => {
  if (!seconds) return '';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

// Collapsed, the grid shows one row; „Mehr anzeigen" opens it to three. A phone's
// two-column grid shows two rows and doubles to four (one row is only two items).
// Rows, not a fixed count, so the last row is full at every width.
const collapsedRows = (columns: number) => (columns <= 2 ? 2 : 1);
const expandedRows = (columns: number) => (columns <= 2 ? 4 : 3);

const FALLBACK_TITLES: Record<RecentItemType, string> = {
  doc: 'Unbenanntes Dokument',
  board: 'Unbenanntes Board',
  image: 'Ohne Titel',
  video: 'Ohne Titel',
  canvas: 'Neuer Canvas',
};

// Faint, fixed-height plate every preview sits on (matches the workspace
// mockup): content lives directly on a tinted surface — no floating paper sheet.
// Mobile shows two tiles per row, so the plate shrinks with the column width —
// a 210px preview above a half-width card would read as a tower.
const PREVIEW_PLATE = 'h-[128px] sm:h-[210px] overflow-hidden bg-grey-50 dark:bg-grey-800/40';

// Schematic preview bodies (placeholder bars, board/table/slides plates) are
// shared with the Office overview — see components/common/SchematicPreviews.

const ImagePlaceholder = () => (
  <div
    className="flex h-[128px] items-center justify-center sm:h-[210px]"
    style={{
      background:
        'repeating-linear-gradient(135deg, var(--color-grey-100) 0 10px, var(--color-grey-200) 10px 20px)',
    }}
    aria-hidden
  >
    <span className="rounded-md bg-white/80 px-2 py-1 text-[11px] text-grey-500 dark:bg-grey-900/70 dark:text-grey-300">
      Bild-Vorschau
    </span>
  </div>
);

/** A thumbnail that fails to load falls back to the placeholder, not a broken image (#4732). */
const ThumbnailOrPlaceholder = ({ src, alt }: { src: string; alt: string }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return <ImagePlaceholder />;
  return (
    <div className={PREVIEW_PLATE}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
};

// Flat preview surface: media fills the plate (object-cover), documents show
// their heading + excerpt directly on the tinted plate, boards a schematic, and
// content-less items the prose outline — no floating paper sheet.
const PreviewArea = memo(({ item }: { item: RecentItem }) => {
  if (item.type === 'image' || item.type === 'video' || item.type === 'canvas') {
    // Images are shared-media backed (item.id is the share token) → responsive
    // variants + BlurHash. Videos and canvases have no image variants, so they
    // keep the plain thumbnail img.
    if (item.type === 'image') {
      return (
        <div className={PREVIEW_PLATE}>
          <SharedMediaImage
            shareToken={item.id}
            alt={item.title || FALLBACK_TITLES[item.type]}
            blurhash={item.blurhash}
            sizes="(max-width: 768px) 50vw, 280px"
            className="h-full w-full object-cover"
          />
        </div>
      );
    }
    if (item.thumbnailUrl) {
      return (
        <ThumbnailOrPlaceholder
          src={resolveApiAssetUrl(shareThumbnailPreviewUrl(item.thumbnailUrl))}
          alt={item.title || FALLBACK_TITLES[item.type]}
        />
      );
    }
    return <ImagePlaceholder />;
  }

  // Tables show a few calm Label · Wert rows, centered on the plate.
  if (isTablePreview(item)) {
    return (
      <div className={PREVIEW_PLATE}>
        <TablePreviewBody content={item.content} />
      </div>
    );
  }

  let body: React.ReactNode;
  if (isSlidesPreview(item)) {
    body = <SlidesPreviewBody content={item.content} />;
  } else if (item.type === 'doc' && item.content?.trim()) {
    const { heading, body: excerpt } = parseDocPreview(item.content);
    body = (
      <div className="flex h-full flex-col justify-center">
        {heading && (
          <p className="m-0 mb-1 line-clamp-2 text-[13px] font-bold leading-snug text-foreground-heading sm:mb-2 sm:text-[15px]">
            {heading}
          </p>
        )}
        {excerpt && (
          <p className="m-0 line-clamp-3 text-[12px] leading-relaxed text-grey-500 dark:text-grey-400 sm:line-clamp-6 sm:text-[14px]">
            {excerpt}
          </p>
        )}
      </div>
    );
  } else if (item.type === 'board') {
    body = <BoardPreviewBody boardType={item.boardType} preview={item.preview} />;
  } else {
    body = <PlaceholderBars />;
  }

  return <div className={cn(PREVIEW_PLATE, 'p-3 text-left sm:p-4')}>{body}</div>;
});
PreviewArea.displayName = 'PreviewArea';

const FavouriteMenuItem = memo(({ id }: { id: string }) => {
  const starred = useIsFavourite(id);
  const toggleFavourite = useSidebarFavouritesStore((s) => s.toggleFavourite);
  return (
    <DropdownMenuItem onClick={() => toggleFavourite(id)}>
      {starred ? <PiStarFill className="text-primary-600 dark:text-primary-400" /> : <PiStar />}
      {starred ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
    </DropdownMenuItem>
  );
});
FavouriteMenuItem.displayName = 'FavouriteMenuItem';

const ImageOwnerCard = memo(
  ({
    item,
    cardClass,
    cardContent,
    onDelete,
  }: {
    item: RecentItem;
    cardClass: string;
    cardContent: React.ReactNode;
    onDelete: (item: RecentItem) => void;
  }) => {
    const [open, setOpen] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const previewUrl = resolveApiAssetUrl(`/api/share/${item.id}/preview`);

    const handleDownload = useCallback(async () => {
      try {
        const res = await apiClient.get<Blob>(`/share/${item.id}/download`, {
          responseType: 'blob',
        });
        await downloadBlob(
          res.data as Blob,
          `${(item.title || 'bild').replace(/[^a-zA-Z0-9_.-]/g, '_')}.png`
        );
      } catch (err) {
        console.warn('[ImageOwnerCard] download failed', err);
      }
    }, [item.id, item.title]);

    const actionBtn =
      // contrast-ok: lightbox action bar, bg-grey-900/80 over bg-black/90, white/90 is above 12:1
      'inline-flex items-center gap-1.5 text-sm text-white/90 hover:text-white px-sm py-xs rounded-full hover:bg-white/10 transition-colors';

    return (
      <>
        <InteractiveCard
          label={item.title || FALLBACK_TITLES[item.type]}
          onActivate={() => setOpen(true)}
          className={cn(cardClass, 'text-left')}
        >
          {cardContent}
        </InteractiveCard>
        <Lightbox
          isOpen={open}
          onClose={() => setOpen(false)}
          imageSrc={previewUrl}
          altText={item.title}
          actions={
            <>
              <button type="button" onClick={handleDownload} className={actionBtn}>
                <Download className="size-4" /> Download
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setShareOpen(true);
                }}
                className={actionBtn}
              >
                <Share2 className="size-4" /> Teilen
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDelete(item);
                }}
                className={cn(actionBtn, 'text-red-300 hover:text-red-200')}
              >
                <Trash2 className="size-4" /> Löschen
              </button>
            </>
          }
        />
        <ShareMediaModal
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          mediaType="image"
          existingShare={{
            shareToken: item.id,
            mediaType: 'image',
            title: item.title,
            status: 'ready',
            createdAt: item.date,
            thumbnailUrl: item.thumbnailUrl,
          }}
        />
      </>
    );
  }
);
ImageOwnerCard.displayName = 'ImageOwnerCard';

const RecentItemCard = memo(
  ({
    item,
    onDelete,
    onShare,
  }: {
    item: RecentItem;
    onDelete: (item: RecentItem) => void;
    onShare: (item: RecentItem) => void;
  }) => {
    const navigate = useNavigate();
    const prefetchCanvasEditor = useCanvasEditorPrefetch();
    const onIntent = item.type === 'canvas' ? () => prefetchCanvasEditor(item.id) : undefined;
    const typeLabel = getTypeLabel(item);
    const fallbackTitle = isTablePreview(item) ? 'Unbenannte Tabelle' : FALLBACK_TITLES[item.type];
    const isShared = !!item.accessType && item.accessType !== 'owner';
    const durationLabel =
      item.type === 'video' && item.duration ? formatDuration(item.duration) : null;
    const scope = getScope(item);
    const sharedSuffix = isShared
      ? item.creatorName
        ? ` · Von ${item.creatorName}`
        : ' · Geteilt'
      : '';
    const metaLine =
      [typeLabel, scope, formatRelativeDate(item.date)].filter(Boolean).join(' · ') + sharedSuffix;

    const cardClass = cn(
      'group flex flex-col overflow-hidden rounded-[14px] border border-grey-200/80 bg-background no-underline',
      'cursor-pointer transition-all duration-200 ease-out',
      'hover:-translate-y-0.5 hover:border-secondary-300 hover:shadow-md',
      'dark:border-grey-700/60 dark:hover:border-secondary-700'
    );

    const cardContent = (
      <>
        <div className="relative">
          <PreviewArea item={item} />
          {durationLabel && (
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
              {durationLabel}
            </span>
          )}
        </div>

        <div className="flex items-start gap-1.5 border-t border-grey-100 px-3 pb-3 pt-2.5 dark:border-grey-700/60 sm:gap-2 sm:px-4 sm:pb-4 sm:pt-3.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:gap-1">
            {/* Phone cards are ~160 px wide: two lines instead of „Neues Dokum…". */}
            <h3 className="m-0 min-w-0 line-clamp-2 break-words text-[14px] font-semibold leading-snug text-foreground-heading sm:line-clamp-1 sm:text-[16px]">
              {item.title || fallbackTitle}
            </h3>
            <p className="m-0 min-w-0 truncate text-xs text-grey-500 dark:text-grey-400 sm:text-[13px]">
              {metaLine}
            </p>
          </div>
          {/* Menu lives in the footer (not an overlay on the preview) so its hit
              target never overlaps the navigable card; CardActionsMenu stops
              propagation *and* preventDefaults internally, so a click here never
              activates the card's InteractiveCard overlay. */}
          <div
            className={cn(
              '-mr-1 shrink-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100',
              interactiveCardControl
            )}
          >
            {/* Someone else's item: only its owner can trash it, and a shared
                design's sharing settings are the owner's too. */}
            <CardActionsMenu
              shareLabel="Teilen"
              {...(isShared && item.type === 'canvas' ? {} : { onShare: () => onShare(item) })}
              {...(isShared ? {} : { onDelete: () => onDelete(item) })}
            >
              {item.type === 'board' && <FavouriteMenuItem id={item.id} />}
            </CardActionsMenu>
          </div>
        </div>
      </>
    );

    if (item.type === 'image' && !item.editor) {
      return (
        <ImageOwnerCard
          item={item}
          cardClass={cardClass}
          cardContent={cardContent}
          onDelete={onDelete}
        />
      );
    }

    return (
      <InteractiveCard
        label={item.title || fallbackTitle}
        onActivate={() =>
          navigate(item.editor === 'profilbild' ? profilbildReopenPath(item.id) : item.href)
        }
        onPointerEnter={onIntent}
        onFocus={onIntent}
        className={cardClass}
      >
        {cardContent}
      </InteractiveCard>
    );
  }
);
RecentItemCard.displayName = 'RecentItemCard';

const RecentReelCard = memo(
  ({
    item,
    onDelete,
    onShare,
  }: {
    item: RecentItem;
    onDelete: (item: RecentItem) => void;
    onShare: (item: RecentItem) => void;
  }) => {
    const navigate = useNavigate();
    const videoId = item.href.includes('project=') ? item.href.split('project=')[1] : item.id;

    return (
      <VideoCard
        src={resolveApiAssetUrl(`/api/subtitler/projects/${videoId}/video`)}
        poster={resolveApiAssetUrl(item.thumbnailUrl)}
        title={item.title || FALLBACK_TITLES.video}
        duration={item.duration}
        aspect="square"
        onTitleClick={() => navigate(item.href)}
        overlay={
          <div className="absolute top-1 right-1 max-sm:opacity-100 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <CardActionsMenu
              shareLabel="Teilen"
              onShare={() => onShare(item)}
              onDelete={() => onDelete(item)}
              className="[&_button]:bg-white/80 dark:[&_button]:bg-grey-800/80 [&_button]:backdrop-blur-sm"
            />
          </div>
        }
      />
    );
  }
);
RecentReelCard.displayName = 'RecentReelCard';

/**
 * The trash kind each DELETE lands in. `item.id` is already the handle the
 * trash addresses: the share token for images, the row id for the rest.
 */
const TRASH_KIND_BY_TYPE: Record<RecentItemType, TrashKind> = {
  doc: 'collaborative_document',
  board: 'collaborative_document',
  canvas: 'collaborative_document',
  image: 'shared_media',
  video: 'subtitler_project',
};

const RecentlyCreatedSection = memo(({ headerAction }: { headerAction?: React.ReactNode }) => {
  const queryClient = useQueryClient();

  const { data: items = [], isLoading, isError, refetch } = useRecentActivity();

  const [expanded, setExpanded] = useState(false);
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const gridId = useId();
  // Phone layout until the grid is measured (it renders after loading). The
  // skeleton and the real grid are never mounted together, so one ref serves both.
  const columns = useGridColumns(grid) || 2;
  const visibleCount = columns * (expanded ? expandedRows(columns) : collapsedRows(columns));
  const [sharing, setSharing] = useState<RecentItem | null>(null);
  const [refusal, setRefusal] = useState<LinkedArticleError | null>(null);

  // Only the delete mutation is used here; the board list is not read, so it must not be fetched.
  const { deleteBoard } = useBoardsTyped({ enabled: false });

  const handleDelete = useCallback(
    (item: RecentItem) => {
      // Both delete paths need an explicit `.catch()` — a bare `.then()`
      // escapes rejections to `window.onunhandledrejection`, which Sentry
      // captures as an unhandled error (the earlier DELETE 401 incident
      // on stale recent-activity entries). On 401/403/404 we invalidate
      // the list so the ghost entry disappears from the UI.
      const onDeleteError = (err: unknown, endpoint: string) => {
        const response =
          typeof err === 'object' && err !== null && 'response' in err
            ? (err as { response?: { status?: number; data?: unknown } }).response
            : undefined;
        const status = response?.status;
        // A blog article's document: the one refusal whose sentence the person gets.
        const refused = docsErrorSchema.safeParse(response?.data);
        if (status === 409 && endpoint.startsWith('/docs/') && refused.success) {
          setRefusal(new LinkedArticleError(item.id, refused.data.error));
          return;
        }
        console.warn('[RecentlyCreatedSection] delete failed', {
          endpoint,
          status,
          itemType: item.type,
          itemId: item.id,
        });
        if (status === 401 || status === 403 || status === 404) {
          void queryClient.invalidateQueries({ queryKey: ['recent-activity'] });
        }
      };

      const trashed = { kind: TRASH_KIND_BY_TYPE[item.type], id: item.id, title: item.title };
      const onDeleted = () => {
        invalidateAfterTrashChange(queryClient, trashed.kind);
        showTrashUndoToast(queryClient, trashed);
      };

      if (item.type === 'board') {
        void deleteBoard
          .mutateAsync(item.id)
          .then(onDeleted)
          .catch((err: unknown) => onDeleteError(err, `board:${String(item.id)}`));
        return;
      }

      if (item.deleteEndpoint) {
        const endpoint = item.deleteEndpoint.replace(/^\/api/, '');
        void apiClient
          .delete(endpoint)
          .then(onDeleted)
          .catch((err: unknown) => onDeleteError(err, endpoint));
      }
    },
    [deleteBoard, queryClient]
  );

  // Every type opens the dialog its own overview uses: a copied editor URL
  // (`/studio/canvas/…`, `/studio/video?project=…`) only ever opened for its owner.
  const handleShare = useCallback((item: RecentItem) => setSharing(item), []);
  const closeSharing = useCallback(() => setSharing(null), []);

  // Shared between the collapsed row and the expanded grid so both layouts stay
  // in sync — videos use the reel card, everything else the generic card.
  const renderCard = (item: RecentItem) =>
    item.type === 'video' ? (
      <RecentReelCard
        key={`${item.type}-${item.id}`}
        item={item}
        onDelete={handleDelete}
        onShare={handleShare}
      />
    ) : (
      <RecentItemCard
        key={`${item.type}-${item.id}`}
        item={item}
        onDelete={handleDelete}
        onShare={handleShare}
      />
    );

  return (
    <section aria-label="Zuletzt" className="flex flex-col">
      <SectionHeader title="Zuletzt" actions={headerAction} />

      {isLoading ? (
        <div ref={setGrid} className={ARBEITEN_GRID}>
          {Array.from({ length: columns * collapsedRows(columns) }, (_, i) => (
            <div
              key={i}
              className="rounded-[14px] border border-grey-200/80 dark:border-grey-700/60 overflow-hidden"
            >
              <Skeleton className="h-[128px] rounded-none sm:h-[210px]" />
              <div className="px-3 py-2.5 sm:px-4 sm:py-3.5">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-4 w-3/4 mt-1.5" />
                <Skeleton className="h-3 w-1/2 mt-1.5" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-2 py-lg text-center">
          <p className="text-sm text-grey-500 dark:text-grey-400">
            Zuletzt bearbeitete Inhalte konnten nicht geladen werden.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="text-sm text-primary-600 hover:text-primary-500 dark:text-primary-400 dark:hover:text-primary-300 cursor-pointer bg-transparent border-none transition-colors"
          >
            Erneut versuchen
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-grey-500 dark:text-grey-400 py-lg text-center">
          Noch keine Inhalte vorhanden.
        </p>
      ) : (
        <>
          <div ref={setGrid} id={gridId} className={ARBEITEN_GRID}>
            {items.slice(0, visibleCount).map(renderCard)}
          </div>
          {items.length > columns * collapsedRows(columns) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-controls={gridId}
              className="mt-md self-center rounded-full px-5 max-md:h-11 max-md:w-full max-md:self-stretch max-md:text-base max-md:font-semibold"
            >
              {expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}
            </Button>
          )}
        </>
      )}

      {refusal && <LinkedArticleDialog refusal={refusal} onClose={() => setRefusal(null)} />}
      {sharing && (sharing.type === 'doc' || sharing.type === 'board') && (
        <Suspense fallback={null}>
          <LazyShareModal
            documentId={sharing.id}
            documentTitle={sharing.title}
            onClose={closeSharing}
          />
        </Suspense>
      )}
      {sharing?.type === 'canvas' && (
        <Suspense fallback={null}>
          <LazyShareCanvasDialog
            canvasId={sharing.id}
            open
            onOpenChange={(open) => !open && closeSharing()}
          />
        </Suspense>
      )}
      {sharing?.type === 'video' && (
        <ShareMediaModal
          isOpen
          onClose={closeSharing}
          mediaType="video"
          projectId={sharing.id}
          defaultTitle={sharing.title}
        />
      )}
      {sharing?.type === 'image' && (
        <ShareMediaModal
          isOpen
          onClose={closeSharing}
          mediaType="image"
          existingShare={{
            shareToken: sharing.id,
            mediaType: 'image',
            title: sharing.title,
            status: 'ready',
            createdAt: sharing.date,
            thumbnailUrl: sharing.thumbnailUrl,
          }}
        />
      )}
    </section>
  );
});

RecentlyCreatedSection.displayName = 'RecentlyCreatedSection';

export default RecentlyCreatedSection;
