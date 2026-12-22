import {
  feedItemDisplayKind,
  groupFeedKindMeta,
  type GroupFeedItem,
  projectAreaOf,
} from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  BoardPreviewBody,
  SlidesPreviewBody,
  TablePreviewBody,
} from '../../../components/common/SchematicPreviews';
import { parseDocPreview } from '../../../utils/parseDocPreview';
import { resolveApiAssetUrl } from '../../../utils/platform';
import { feedItemHref, feedItemIcon } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './projectChats';

/** Höhe der Vorschau: im Widget, in der vollen Ansicht und in den beiden Handy-Größen. */
const PLATE_HEIGHT = {
  widget: 'h-[132px] rounded-[14px]',
  view: 'h-[172px] rounded-[16px]',
  strip: 'h-24 rounded-[14px]',
  phone: 'h-[124px] rounded-[14px]',
} as const;
export type WorkplaceTileSize = keyof typeof PLATE_HEIGHT;

/** Ein Inhalt im Workplace: Vorschau, darunter der Titel in einer Zeile. */
export function WorkplaceTile({ item, size }: { item: GroupFeedItem; size: WorkplaceTileSize }) {
  const Icon = feedItemIcon(item);
  const href = feedItemHref(item);
  const meta = [
    groupFeedKindMeta(feedItemDisplayKind(item)).label,
    item.sharedByName,
    item.sharedAt ? formatRelativeDate(item.sharedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          'block overflow-hidden bg-primary-50 transition-shadow group-hover/tile:shadow-md dark:bg-primary-900/40',
          PLATE_HEIGHT[size]
        )}
      >
        <TilePreview item={item} icon={<Icon aria-hidden className="size-7" />} />
      </span>
      <span className={cn('truncate text-foreground', size !== 'strip' && 'font-bold')}>
        {item.title}
      </span>
    </>
  );
  const tile = 'group/tile flex min-w-0 flex-col gap-2 rounded-[14px] text-base no-underline';
  return href ? (
    <Link to={href} title={meta} className={tile}>
      {body}
    </Link>
  ) : (
    <div title={meta} className={tile}>
      {body}
    </div>
  );
}

/**
 * Bild oder Poster füllt die Fläche; Dokumente liegen als weißes Blatt darauf,
 * mit dem Abriss aus dem Inhalt, wo es einen gibt. Ein Bild, das nicht lädt,
 * fällt aufs Icon zurück statt kaputt zu bleiben (#4732).
 */
function TilePreview({ item, icon }: { item: GroupFeedItem; icon: ReactNode }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const kind = feedItemDisplayKind(item);
  const iconPlate = (
    <span className="grid size-full place-items-center bg-primary-100 text-primary-600 dark:bg-primary-900 dark:text-primary-100">
      {icon}
    </span>
  );

  if (item.thumbnailUrl) {
    const src = resolveApiAssetUrl(item.thumbnailUrl);
    if (failedSrc === src) return iconPlate;
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError ist der Ladefehler-Rückfall, keine Interaktion
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="size-full object-cover"
        onError={() => setFailedSrc(src)}
      />
    );
  }
  if (projectAreaOf(item) !== 'office') return iconPlate;

  let body: ReactNode = null;
  if (kind === 'board' && item.boardPreview) {
    body = (
      <BoardPreviewBody
        boardType={item.boardPreview.boardType}
        preview={item.boardPreview.preview}
      />
    );
  } else if (item.previewContent) {
    if (kind === 'sheet') {
      body = <TablePreviewBody content={item.previewContent} />;
    } else if (kind === 'pres') {
      body = <SlidesPreviewBody content={item.previewContent} />;
    } else if (kind === 'doc') {
      const { heading, body: excerpt } = parseDocPreview(item.previewContent);
      if (heading || excerpt) {
        body = (
          <>
            {heading && (
              <span className="mb-1.5 line-clamp-3 text-[15px] leading-snug font-bold text-primary-600 dark:text-primary-400">
                {heading}
              </span>
            )}
            {excerpt && (
              <span className="line-clamp-[9] text-[12px] leading-relaxed text-muted-foreground">
                {excerpt}
              </span>
            )}
          </>
        );
      }
    }
  }
  return (
    <span className="mx-auto mt-[7%] flex h-full w-[62%] min-w-24 max-w-40 flex-col overflow-hidden rounded-t-[6px] bg-card px-2.5 py-3 text-left shadow-sm">
      {body ? (
        <span className="block h-full [zoom:0.62]">{body}</span>
      ) : (
        <span className="text-primary-600 dark:text-primary-400">{icon}</span>
      )}
    </span>
  );
}
