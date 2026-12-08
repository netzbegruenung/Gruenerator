import {
  feedItemDisplayKind,
  GROUP_FEED_KINDS,
  groupFeedKindMeta,
  type GroupFeedItem,
  type GroupFeedKind,
} from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { type ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { resolveApiAssetUrl } from '../../../utils/platform';
import { feedItemHref, feedItemIcon } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './SpaceChatsSection';

interface ProjectContentsPaneProps {
  items: GroupFeedItem[];
  /** Füllt den leeren Reiter: Hinweis, wozu er da ist. */
  emptyText: string;
  /** „Neu“ — oben rechts, im leeren Reiter unter dem Hinweis; null, wo die Person nichts anlegen darf. */
  action?: ReactNode;
  /** Beschriftung der Liste für Screenreader, z. B. „Projektoffice“. */
  label: string;
}

/**
 * Reiter „Projektoffice“ und „Projektstudio“: das gemeinsam Erstellte als Kacheln,
 * mit Filter nach Art und „Neu“. Verwalten (Rolle, Entfernen) bleibt an der Karte rechts.
 */
export function ProjectContentsPane({ items, emptyText, action, label }: ProjectContentsPaneProps) {
  const [kind, setKind] = useState<GroupFeedKind | null>(null);
  const kinds = useMemo(
    () =>
      GROUP_FEED_KINDS.map((k) => ({
        id: k.id,
        plural: k.plural,
        count: items.filter((i) => feedItemDisplayKind(i) === k.id).length,
      })).filter((k) => k.count > 0),
    [items]
  );
  const active = kind && kinds.some((k) => k.id === kind) ? kind : null;
  const shown = active ? items.filter((i) => feedItemDisplayKind(i) === active) : items;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-md py-xl">
        <p className="m-0 text-center text-[15px] text-muted-foreground">{emptyText}</p>
        {action}
      </div>
    );
  }

  const chip = (selected: boolean) =>
    cn(
      'min-h-8 cursor-pointer whitespace-nowrap rounded-full border px-2.5 text-[13px]',
      selected
        ? 'border-primary-100 bg-primary-100 font-bold text-primary-800 dark:border-primary-900 dark:bg-primary-900 dark:text-primary-100'
        : 'border-grey-200 bg-card text-foreground hover:bg-background-alt dark:border-grey-700'
    );

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {kinds.length > 1 ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Nach Art filtern">
            <button
              type="button"
              aria-pressed={!active}
              className={chip(!active)}
              onClick={() => setKind(null)}
            >
              Alle {items.length}
            </button>
            {kinds.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-pressed={active === k.id}
                className={chip(active === k.id)}
                onClick={() => setKind(k.id)}
              >
                {k.plural} {k.count}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        {action}
      </div>
      <ul
        aria-label={label}
        className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-md p-0"
      >
        {shown.map((item) => (
          <li key={item.key}>
            <ContentTile item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ContentTile({ item }: { item: GroupFeedItem }) {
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
      <div className="grid h-[104px] place-items-center overflow-hidden bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100">
        {item.thumbnailUrl ? (
          <img
            src={resolveApiAssetUrl(item.thumbnailUrl)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <Icon aria-hidden className="size-7" />
        )}
      </div>
      <div className="px-3 py-2.5 text-[13px]">
        <span className="line-clamp-2 font-semibold text-foreground">{item.title}</span>
        <small className="mt-0.5 block truncate text-xs text-muted-foreground">{meta}</small>
      </div>
    </>
  );
  const tile = 'block h-full overflow-hidden rounded-[20px] bg-card shadow-sm no-underline';
  return href ? (
    <Link to={href} className={cn(tile, 'transition-shadow hover:shadow-md')}>
      {body}
    </Link>
  ) : (
    <div className={tile}>{body}</div>
  );
}
