import {
  PROJECT_SEARCH_STATE_LABELS,
  groupFeedKindMeta,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { PiChatsCircle, PiDotsThreeVertical, PiPencilSimple } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { FEED_KIND_ICONS, feedItemHref } from '../config/groupFeedPresentation';

import { type ShareActions, ShareMenuItems, hasShareMenu, projectRoleLabel } from './shareActions';

const rowCls =
  'flex min-w-0 flex-1 items-center gap-sm rounded-md px-sm py-2 text-left text-foreground no-underline';

/** Eine Zeile der Rezepte-Karte: öffnet das Ziel, Entfernen und Besprechen hängen am Menü. */
export function KnowledgeRow({
  item,
  onUseTemplate,
  actions,
  onDiscuss,
  onEdit = null,
  hideKind = false,
}: {
  item: GroupFeedItem;
  onUseTemplate: (id: string) => void;
  actions: ShareActions | null;
  /** null: kein Austausch hier (niemand sonst im Projekt). */
  onDiscuss: ((item: GroupFeedItem) => void) | null;
  /** „Bearbeiten" im Menü — nur wo die Person den Inhalt selbst ändern darf. */
  onEdit?: (() => void) | null;
  /** In einer Karte, die nur eine Art zeigt (Rezepte), ist die Art kein Hinweis. */
  hideKind?: boolean;
}) {
  const Icon = FEED_KIND_ICONS[item.kind];
  const content: ReactNode = (
    <>
      <Icon aria-hidden className="size-[18px] shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="min-w-0 flex-1 truncate text-[15px]">{item.title}</span>
      {item.searchState && item.searchState !== 'ready' && (
        // Nur der Punkt: die Zahl steht über der Liste, der Titel braucht die Breite.
        <span
          className="flex shrink-0 items-center"
          title={PROJECT_SEARCH_STATE_LABELS[item.searchState]}
        >
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${
              item.searchState === 'failed' ? 'bg-red-600' : 'bg-amber-500'
            }`}
          />
          <span className="sr-only">{PROJECT_SEARCH_STATE_LABELS[item.searchState]}</span>
        </span>
      )}
      <span className="shrink-0 text-[13px] text-muted-foreground">
        {[hideKind ? null : groupFeedKindMeta(item.kind).label, projectRoleLabel(item)]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </>
  );
  const href = feedItemHref(item);
  const canDiscuss = !!onDiscuss && !!item.share;
  const hasMenu = !!onEdit || canDiscuss || hasShareMenu(item, actions);

  return (
    <li className="flex items-center rounded-md transition-colors hover:bg-background-alt">
      {item.kind === 'sharepic-template' ? (
        <button
          type="button"
          onClick={() => onUseTemplate(item.id)}
          className={`${rowCls} cursor-pointer border-none bg-transparent font-[inherit]`}
        >
          {content}
        </button>
      ) : href ? (
        <Link to={href} className={rowCls}>
          {content}
        </Link>
      ) : (
        <div className={rowCls}>{content}</div>
      )}
      {hasMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 rounded-full"
              aria-label={`Weitere Aktionen für ${item.title}`}
            >
              <PiDotsThreeVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onEdit && (
              <DropdownMenuItem onSelect={onEdit}>
                <PiPencilSimple aria-hidden className="mr-xs size-4" />
                Bearbeiten
              </DropdownMenuItem>
            )}
            {canDiscuss && onDiscuss && (
              <DropdownMenuItem onSelect={() => onDiscuss(item)}>
                <PiChatsCircle aria-hidden className="mr-xs size-4" />
                Im Austausch besprechen
              </DropdownMenuItem>
            )}
            {actions && (
              <ShareMenuItems
                item={item}
                actions={actions}
                leadingSeparator={canDiscuss || !!onEdit}
              />
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
