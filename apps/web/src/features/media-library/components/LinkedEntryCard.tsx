import { designLabel } from '@gruenerator/shared/studio';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  InteractiveCard,
} from '@gruenerator/ui';
import { Copy, ExternalLink, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { memo, type JSX } from 'react';

import { galleryCard, overlayAction, overlayRow } from '../../../components/common/Gallery/parts';
import { resolveApiAssetUrl, shareThumbnailPreviewUrl } from '../../../utils/platform';
import { formatMediaDate } from '../mediaFormat';

import type { MediathekEntry } from '../hooks/useMediathek';

import { cn } from '@/utils/cn';

type LinkedEntry = Exclude<MediathekEntry, { kind: 'media' }>;
type DesignEntry = Extract<LinkedEntry, { kind: 'canvas' }>;

export interface LinkedEntryCardProps {
  entry: LinkedEntry;
  onOpen: (entry: LinkedEntry) => void;
  onDelete: (entry: LinkedEntry) => void;
  /** Designs only: a copy next to the original. */
  onDuplicate?: (entry: DesignEntry) => void;
  /** Designs only. */
  onRename?: (entry: DesignEntry) => void;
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
  onDuplicate,
  onRename,
}: LinkedEntryCardProps): JSX.Element {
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
              {entry.kind === 'canvas' && onDuplicate && (
                <DropdownMenuItem onSelect={() => onDuplicate(entry)}>
                  <Copy aria-hidden /> Duplizieren
                </DropdownMenuItem>
              )}
              {entry.kind === 'canvas' && onRename && (
                <DropdownMenuItem onSelect={() => onRename(entry)}>
                  <Pencil aria-hidden /> Umbenennen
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
