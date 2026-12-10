import {
  sharepicFormatSchema,
  SHAREPIC_SIZE_LABELS,
  type SharepicFormat,
} from '@gruenerator/contracts';
import { designLabel, DESIGN_FORMAT_OPTIONS } from '@gruenerator/shared/studio';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  InteractiveCard,
} from '@gruenerator/ui';
import {
  BookmarkPlus,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Scaling,
  Share2,
  Trash2,
} from 'lucide-react';
import { memo, type JSX } from 'react';

import { galleryCard, overlayAction, overlayRow } from '../../../components/common/Gallery/parts';
import { resolveApiAssetUrl, shareThumbnailPreviewUrl } from '../../../utils/platform';
import { formatMediaDate } from '../mediaFormat';

import type { MediathekEntry } from '../hooks/useMediathek';

import { cn } from '@/utils/cn';

type LinkedEntry = Exclude<MediathekEntry, { kind: 'media' }>;
type DesignEntry = Extract<LinkedEntry, { kind: 'canvas' }>;
type ReelEntry = Extract<LinkedEntry, { kind: 'video' }>;

/** The four sharepic sizes „Größe ändern" offers, named like the format strip where it has a tile. */
const SIZE_OPTIONS = sharepicFormatSchema.options.map((format) => ({
  format,
  label:
    DESIGN_FORMAT_OPTIONS.find((option) => option.format === format)?.label ??
    `Beitrag · ${SHAREPIC_SIZE_LABELS[format]}`,
}));

export interface LinkedEntryCardProps {
  entry: LinkedEntry;
  onOpen: (entry: LinkedEntry) => void;
  onDelete: (entry: LinkedEntry) => void;
  onRename?: (entry: LinkedEntry) => void;
  /** Designs (PNG, a ZIP for several pages) and Reels (the finished MP4). */
  onDownload?: (entry: DesignEntry | ReelEntry) => void;
  /** Designs and Reels; a Video-Editor project has no share of its own. */
  onShare?: (entry: DesignEntry | ReelEntry) => void;
  /** Designs only: a copy next to the original. */
  onDuplicate?: (entry: DesignEntry) => void;
  /** Designs in a sharepic size only: a copy laid out for another one. */
  onResize?: (entry: DesignEntry, format: SharepicFormat) => void;
  /** Designs only. */
  onSaveAsTemplate?: (entry: DesignEntry) => void;
  /** Designs only: the editor with its chat open. */
  onEditInChat?: (entry: DesignEntry) => void;
  /** Reels only: the same video with its captions in the Video-Editor. */
  onOpenInVideoEditor?: (entry: ReelEntry) => void;
}

/** The line under the title; a design is named after its format. */
function kindLabel(entry: LinkedEntry): string {
  if (entry.kind === 'canvas') return designLabel(entry);
  return entry.kind === 'video' ? 'Reel' : 'Videoprojekt';
}

/**
 * A Reel, a Video-Editor project or an editable canvas Sharepic in the
 * Mediathek: same card as a media file, but it opens its editor instead of the
 * detail dialog — there is no file behind it to download or describe.
 */
export const LinkedEntryCard = memo(function LinkedEntryCard({
  entry,
  onOpen,
  onDelete,
  onRename,
  onDownload,
  onShare,
  onDuplicate,
  onResize,
  onSaveAsTemplate,
  onEditInChat,
  onOpenInVideoEditor,
}: LinkedEntryCardProps): JSX.Element {
  // „Größe ändern" lays a design out for another sharepic size; banners, decks and print have none.
  const sizes =
    entry.kind === 'canvas' && sharepicFormatSchema.safeParse(entry.format).success
      ? SIZE_OPTIONS.filter((size) => size.format !== entry.format)
      : [];

  const thumbnail =
    entry.kind === 'canvas'
      ? resolveApiAssetUrl(shareThumbnailPreviewUrl(entry.thumbnailUrl ?? undefined))
      : resolveApiAssetUrl(entry.thumbnailUrl ?? undefined);

  return (
    <InteractiveCard label={entry.title} onActivate={() => onOpen(entry)} className={galleryCard}>
      <div
        className={cn(
          'relative flex aspect-square w-full items-center justify-center overflow-hidden bg-background-alt',
          entry.kind === 'canvas' && 'p-[6%] [&_img]:rounded-sm'
        )}
      >
        {thumbnail ? (
          <img
            src={thumbnail}
            alt=""
            loading="lazy"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="select-none text-4xl" aria-hidden>
            {entry.kind === 'canvas' ? '🖼' : '🎬'}
          </span>
        )}

        <div className={overlayRow}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(overlayAction, 'hover:bg-[#0f1210]/85')}
                aria-label={`Aktionen für ${entry.title}`}
                title="Aktionen"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onOpen(entry)}>
                <ExternalLink aria-hidden /> Im Editor öffnen
              </DropdownMenuItem>
              {entry.kind === 'canvas' && onEditInChat && (
                <DropdownMenuItem onSelect={() => onEditInChat(entry)}>
                  <MessageSquare aria-hidden /> Im Chat bearbeiten
                </DropdownMenuItem>
              )}
              {entry.kind === 'video' && onOpenInVideoEditor && (
                <DropdownMenuItem onSelect={() => onOpenInVideoEditor(entry)}>
                  <Clapperboard aria-hidden /> Im Video-Editor öffnen
                </DropdownMenuItem>
              )}
              {entry.kind !== 'videoProject' && (onDownload || onShare) && (
                <>
                  <DropdownMenuSeparator />
                  {onDownload && (
                    <DropdownMenuItem onSelect={() => onDownload(entry)}>
                      <Download aria-hidden /> Herunterladen
                    </DropdownMenuItem>
                  )}
                  {onShare && (
                    <DropdownMenuItem onSelect={() => onShare(entry)}>
                      <Share2 aria-hidden /> Teilen
                    </DropdownMenuItem>
                  )}
                </>
              )}
              <DropdownMenuSeparator />
              {entry.kind === 'canvas' && onDuplicate && (
                <DropdownMenuItem onSelect={() => onDuplicate(entry)}>
                  <Copy aria-hidden /> Duplizieren
                </DropdownMenuItem>
              )}
              {onRename && (
                <DropdownMenuItem onSelect={() => onRename(entry)}>
                  <Pencil aria-hidden /> Umbenennen
                </DropdownMenuItem>
              )}
              {entry.kind === 'canvas' && onResize && sizes.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Scaling aria-hidden /> Größe ändern
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {sizes.map((size) => (
                      <DropdownMenuItem
                        key={size.format}
                        onSelect={() => onResize(entry, size.format)}
                      >
                        {size.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {entry.kind === 'canvas' && onSaveAsTemplate && (
                <DropdownMenuItem onSelect={() => onSaveAsTemplate(entry)}>
                  <BookmarkPlus aria-hidden /> Als Vorlage speichern
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(entry)}>
                <Trash2 aria-hidden /> In den Papierkorb
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col gap-1 px-4 pt-3.5 pb-4">
        <h3
          className="truncate text-[0.9375rem] font-semibold text-foreground-heading"
          title={entry.title}
        >
          {entry.title}
        </h3>
        <p className="m-0 truncate text-sm text-grey-600 dark:text-grey-400">
          {kindLabel(entry)} · {formatMediaDate(entry.date)}
        </p>
      </div>
    </InteractiveCard>
  );
});
