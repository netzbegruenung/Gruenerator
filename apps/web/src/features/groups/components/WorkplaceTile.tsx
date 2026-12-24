import {
  feedItemDisplayKind,
  groupFeedKindMeta,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { feedItemHref, feedItemIcon } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './projectChats';

/** Höhe der Kachel: im Widget, in der vollen Ansicht und in den beiden Handy-Größen. */
const PLATE_HEIGHT = {
  widget: 'h-[132px] rounded-control',
  view: 'h-[172px] rounded-[16px]',
  strip: 'h-24 rounded-control',
  phone: 'h-[124px] rounded-control',
} as const;
export type WorkplaceTileSize = keyof typeof PLATE_HEIGHT;

/** Ein Inhalt im Workplace: das Symbol seiner Art, darunter der Titel. */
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
          'grid place-items-center bg-primary-50 text-muted-foreground transition-shadow group-hover/tile:shadow-md dark:bg-primary-900/40',
          PLATE_HEIGHT[size]
        )}
      >
        <Icon className="size-8" />
      </span>
      <span className="truncate text-widget text-foreground">{item.title}</span>
    </>
  );
  const tile = 'group/tile flex min-w-0 flex-col gap-2 rounded-control text-base no-underline';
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
