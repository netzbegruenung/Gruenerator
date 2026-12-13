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

import {
  BoardPreviewBody,
  SlidesPreviewBody,
  TablePreviewBody,
} from '../../../components/common/SchematicPreviews';
import { parseDocPreview } from '../../../utils/parseDocPreview';
import { resolveApiAssetUrl } from '../../../utils/platform';
import { feedItemHref, feedItemIcon } from '../config/groupFeedPresentation';

import { formatRelativeDate } from './SpaceChatsSection';

interface ProjectContentsPaneProps {
  items: GroupFeedItem[];
  /** Füllt den leeren Reiter: Hinweis, wozu er da ist. */
  emptyText: string;
  /** „Neu“ — oben rechts, im leeren Reiter unter dem Hinweis; null, wo die Person nichts anlegen darf. */
  action?: ReactNode;
  /** Beschriftung der Liste für Screenreader, z. B. „Office“. */
  label: string;
}

/**
 * Reiter „Office“ und „Studio“: das gemeinsam Erstellte als Kacheln,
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
      <TilePreview item={item} icon={<Icon aria-hidden className="size-7" />} />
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

const PLATE = 'h-[120px] overflow-hidden';

/**
 * Vorschau wie in „Zuletzt bearbeitet": Bild bzw. Poster, sonst der Abriss aus
 * dem Inhalt (Doc-Auszug, Tabellenzeilen, Folien, Board-Spalten), sonst das Icon.
 * Ein Bild, das nicht lädt, fällt aufs Icon zurück statt kaputt zu bleiben (#4732).
 */
function TilePreview({ item, icon }: { item: GroupFeedItem; icon: ReactNode }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const kind = feedItemDisplayKind(item);
  const iconPlate = (
    <div
      className={cn(
        PLATE,
        'grid place-items-center bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100'
      )}
    >
      {icon}
    </div>
  );

  if (item.thumbnailUrl) {
    const src = resolveApiAssetUrl(item.thumbnailUrl);
    if (failedSrc === src) return iconPlate;
    return (
      <div className={cn(PLATE, 'bg-grey-100 dark:bg-grey-800')}>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError ist der Ladefehler-Rückfall, keine Interaktion */}
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      </div>
    );
  }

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
          <div className="flex h-full flex-col justify-center">
            {heading && (
              <p className="m-0 mb-1 line-clamp-2 text-[13px] leading-snug font-bold text-foreground-heading">
                {heading}
              </p>
            )}
            {excerpt && (
              <p className="m-0 line-clamp-3 text-[12px] leading-relaxed text-grey-500 dark:text-grey-400">
                {excerpt}
              </p>
            )}
          </div>
        );
      }
    }
  }
  if (!body) return iconPlate;
  return (
    <div className={cn(PLATE, 'bg-grey-50 p-3 text-left dark:bg-grey-800/40')} aria-hidden>
      {body}
    </div>
  );
}
