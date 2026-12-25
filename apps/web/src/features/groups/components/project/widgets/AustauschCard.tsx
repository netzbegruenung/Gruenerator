import { austauschItems, type GroupFeedItem, personInitials } from '@gruenerator/shared/groups';
import {
  WidgetCard,
  WidgetPlacementContext,
  widgetAction,
  WidgetNote,
  WidgetRow,
} from '@gruenerator/ui';
import { useContext, useMemo } from 'react';
import { PiChatText } from 'react-icons/pi';

import { formatRelativeDate } from '../../projectChats';

interface AustauschCardProps {
  items: GroupFeedItem[];
  /** Öffnet den Austausch, mit `shareId` direkt an diesem Beitrag. */
  onOpen: (shareId: string | null) => void;
  /** Öffnet den Austausch mit leerem Beitragsfeld; null: hier darf man nicht schreiben. */
  onWrite: (() => void) | null;
}

/** Widget „Austausch": die neuesten Beiträge und besprochenen Freigaben. */
export function AustauschCard({ items, onOpen, onWrite }: AustauschCardProps) {
  const placement = useContext(WidgetPlacementContext);
  const posts = useMemo(() => austauschItems(items, new Set(), null), [items]);
  return (
    <WidgetCard
      icon={PiChatText}
      title="Austausch"
      onTitle={() => onOpen(null)}
      actions={
        onWrite && (
          <button type="button" onClick={onWrite} className={widgetAction}>
            Neuer Beitrag
          </button>
        )
      }
    >
      {posts.length === 0 ? (
        <WidgetNote>Noch keine Beiträge.</WidgetNote>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {posts.slice(0, placement === 'main' ? 4 : 3).map((item) => (
            <li key={item.key}>
              <WidgetRow size="lg" onClick={() => onOpen(item.share?.shareId ?? null)}>
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700 dark:bg-primary-900 dark:text-primary-100"
                >
                  {personInitials(item.sharedByName ?? '?')}
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-snug">
                  <span className="truncate">{item.sharedByName ?? 'Jemand'}</span>
                  <span className="truncate text-muted-foreground">
                    {item.share?.note || item.title}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {item.sharedAt ? formatRelativeDate(item.sharedAt) : null}
                </span>
              </WidgetRow>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}
