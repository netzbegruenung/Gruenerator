import {
  feedItemDisplayKind,
  groupFeedKindMeta,
  type GroupFeedItem,
  projectAreaOf,
} from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { feedItemHref, feedItemIcon } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './projectChats';

/** Höhe der Kachel: im Widget, in der vollen Ansicht und in den beiden Handy-Größen. */
const PLATE_HEIGHT = {
  widget: 'h-[132px] rounded-[14px]',
  view: 'h-[172px] rounded-[16px]',
  strip: 'h-24 rounded-[14px]',
  phone: 'h-[124px] rounded-[14px]',
} as const;
export type WorkplaceTileSize = keyof typeof PLATE_HEIGHT;

/** Ein Inhalt im Workplace: Dokumente als Blatt, Medien als Symbol, darunter der Titel. */
export function WorkplaceTile({ item, size }: { item: GroupFeedItem; size: WorkplaceTileSize }) {
  const Icon = feedItemIcon(item);
  const isDocument = projectAreaOf(item) === 'office';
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
          'block overflow-hidden transition-shadow group-hover/tile:shadow-md',
          isDocument
            ? 'bg-primary-50 dark:bg-primary-900/40'
            : 'grid place-items-center bg-primary-100 text-primary-600 dark:bg-primary-900 dark:text-primary-100',
          PLATE_HEIGHT[size]
        )}
      >
        {isDocument ? <Sheet /> : <Icon className="size-8" />}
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

/** Ein Blatt mit angedeuteten Zeilen: ruhiger als ein Abriss des Inhalts, der Titel steht darunter. */
function Sheet() {
  return (
    <span className="mx-auto flex h-[82%] w-[62%] max-w-40 translate-y-[22%] flex-col gap-[7px] rounded-t-[6px] bg-card px-3 pt-3.5 shadow-sm">
      <span className="h-[7px] w-[70%] rounded-full bg-primary-600 dark:bg-primary-400" />
      {['w-full', 'w-full', 'w-[60%]'].map((width, i) => (
        <span
          // eslint-disable-next-line react/no-array-index-key -- feste Zeilen, die Stelle ist die Identität
          key={i}
          className={cn('h-1 rounded-full bg-grey-200 dark:bg-grey-600', width)}
        />
      ))}
    </span>
  );
}
