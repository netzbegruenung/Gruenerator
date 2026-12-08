import {
  GROUP_FEED_KINDS,
  groupFeedKindMeta,
  type GroupFeedItem,
  type GroupFeedKind,
} from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { resolveApiAssetUrl } from '../../../utils/platform';
import { FEED_KIND_ICONS, feedItemHref } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './SpaceChatsSection';

interface ProjectContentsPaneProps {
  items: GroupFeedItem[];
  /** Füllt den leeren Reiter: „+“ oder Hinweis, wer hier etwas ablegen darf. */
  emptyText: string;
}

/**
 * Reiter „Inhalte": alles Erstellte und Hochgeladene als Kacheln, mit Filter
 * nach Art. Verwalten (Rolle, Entfernen) bleibt an der Karte rechts.
 */
export function ProjectContentsPane({ items, emptyText }: ProjectContentsPaneProps) {
  const [kind, setKind] = useState<GroupFeedKind | null>(null);
  const kinds = useMemo(
    () =>
      GROUP_FEED_KINDS.map((k) => ({
        id: k.id,
        plural: k.plural,
        count: items.filter((i) => i.kind === k.id).length,
      })).filter((k) => k.count > 0),
    [items]
  );
  const active = kind && kinds.some((k) => k.id === kind) ? kind : null;
  const shown = active ? items.filter((i) => i.kind === active) : items;

  if (items.length === 0) {
    return <p className="m-0 py-xl text-center text-[15px] text-muted-foreground">{emptyText}</p>;
  }

  const chip = (selected: boolean) =>
    cn(
      'min-h-8 cursor-pointer whitespace-nowrap rounded-full border px-2.5 text-[13px]',
      selected
        ? 'border-primary-100 bg-primary-100 font-bold text-primary-800 dark:border-primary-900 dark:bg-primary-900 dark:text-primary-100'
        : 'border-grey-200 bg-card text-foreground hover:bg-background-alt dark:border-grey-700'
    );

  return (
    <div className="flex flex-col gap-sm">
      {kinds.length > 1 && (
        <div className="flex flex-wrap gap-[5px]" role="group" aria-label="Nach Art filtern">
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
      )}
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 p-0">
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
  const Icon = FEED_KIND_ICONS[item.kind];
  const href = feedItemHref(item);
  const meta = [
    groupFeedKindMeta(item.kind).label,
    item.sharedByName,
    item.sharedAt ? formatRelativeDate(item.sharedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const body = (
    <>
      <div className="grid h-[78px] place-items-center overflow-hidden bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100">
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
      <div className="px-2.5 py-2 text-[13px]">
        <span className="line-clamp-2 font-semibold text-foreground">{item.title}</span>
        <small className="block truncate text-xs text-muted-foreground">{meta}</small>
      </div>
    </>
  );
  const tile =
    'block h-full overflow-hidden rounded-[14px] bg-card shadow-[0_2px_8px_rgba(0,0,0,0.05)] no-underline';
  return href ? (
    <Link to={href} className={cn(tile, 'transition-shadow hover:shadow-md')}>
      {body}
    </Link>
  ) : (
    <div className={tile}>{body}</div>
  );
}
