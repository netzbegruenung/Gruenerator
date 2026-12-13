import { MediaPreview } from '@gruenerator/shared/media-library/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  InteractiveCard,
} from '@gruenerator/ui';
import {
  Captions,
  Clapperboard,
  Download,
  Eye,
  MoreHorizontal,
  PenTool,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react';
import { memo, type JSX } from 'react';

import { galleryCard, overlayAction, overlayRow } from '../../../components/common/Gallery/parts';
import { useSharedMediaUrlOptions } from '../../../components/common/SharedMediaImage';
import { formatMediaDate, mediaKindLabel, mediaTitle } from '../mediaFormat';

import type { MediaItem } from '@gruenerator/shared/media-library';

import { cn } from '@/utils/cn';

// Small grid tiles render ~230px (165px on mobile), large ones up to ~400px.
const CARD_SIZES = '(max-width: 768px) 50vw, 400px';

export interface MediaCardProps {
  item: MediaItem;
  /** Grid index; the first row loads eagerly (better LCP). */
  index?: number;
  onOpen: (item: MediaItem) => void;
  onDownload: (item: MediaItem) => void;
  /** Omitted for items that cannot be shared (audio). */
  onShare?: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
  onRename?: (item: MediaItem) => void;
  /** Images only: a new design with the image as its background. */
  onOpenAsDesign?: (item: MediaItem) => void;
  /** Videos only: the subtitle flow (Simple Reel) with this video. */
  onSubtitle?: (item: MediaItem) => void;
  /** Videos only: a Video-Editor project with this video as its clip. */
  onOpenInVideoEditor?: (item: MediaItem) => void;
}

/**
 * Mediathek card in the Vorlagen look: the item contained on a square neutral
 * stage (never cropped), download and a menu as frosted overlay buttons, and
 * title, kind, date and size below.
 */
export const MediaCard = memo(function MediaCard({
  item,
  index = 0,
  onOpen,
  onDownload,
  onShare,
  onDelete,
  onRename,
  onOpenAsDesign,
  onSubtitle,
  onOpenInVideoEditor,
}: MediaCardProps): JSX.Element {
  const urlOptions = useSharedMediaUrlOptions(item.shareToken);
  const title = mediaTitle(item);

  return (
    <InteractiveCard label={title} onActivate={() => onOpen(item)} className={galleryCard}>
      <div
        className={cn(
          'relative flex aspect-square w-full items-center justify-center overflow-hidden bg-background-alt',
          item.mediaType === 'image' && 'p-[6%] [&_img]:rounded-sm'
        )}
      >
        <MediaPreview item={item} priority={index < 6} sizes={CARD_SIZES} {...urlOptions} />

        <div className={overlayRow}>
          <button
            type="button"
            onClick={() => onDownload(item)}
            className={cn(overlayAction, 'hover:bg-[#0f1210]/85')}
            aria-label={`${title} herunterladen`}
            title="Herunterladen"
          >
            <Download className="size-4" aria-hidden />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(overlayAction, 'hover:bg-[#0f1210]/85')}
                aria-label={`Aktionen für ${title}`}
                title="Aktionen"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onOpen(item)}>
                <Eye aria-hidden /> Ansehen &amp; bearbeiten
              </DropdownMenuItem>
              {item.mediaType === 'image' && onOpenAsDesign && (
                <DropdownMenuItem onSelect={() => onOpenAsDesign(item)}>
                  <PenTool aria-hidden /> Als Design öffnen
                </DropdownMenuItem>
              )}
              {item.mediaType === 'video' && onSubtitle && (
                <DropdownMenuItem onSelect={() => onSubtitle(item)}>
                  <Captions aria-hidden /> Untertiteln
                </DropdownMenuItem>
              )}
              {item.mediaType === 'video' && onOpenInVideoEditor && (
                <DropdownMenuItem onSelect={() => onOpenInVideoEditor(item)}>
                  <Clapperboard aria-hidden /> Im Video-Editor öffnen
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onDownload(item)}>
                <Download aria-hidden /> Herunterladen
              </DropdownMenuItem>
              {onShare && (
                <DropdownMenuItem onSelect={() => onShare(item)}>
                  <Share2 aria-hidden /> Teilen
                </DropdownMenuItem>
              )}
              {onRename && (
                <DropdownMenuItem onSelect={() => onRename(item)}>
                  <Pencil aria-hidden /> Umbenennen
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}>
                <Trash2 aria-hidden /> In den Papierkorb
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col gap-1 px-4 pt-3.5 pb-4">
        <h3
          className="truncate text-[0.9375rem] font-semibold text-foreground-heading"
          title={title}
        >
          {title}
        </h3>
        <p className="m-0 truncate text-sm text-grey-600 dark:text-grey-400">
          {mediaKindLabel(item)} · {formatMediaDate(item.createdAt)}
        </p>
      </div>
    </InteractiveCard>
  );
});
