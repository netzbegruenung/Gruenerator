import {
  type GroupFeedItem,
  personInitials,
  timelineEntries,
  timelineSentence,
} from '@gruenerator/shared/groups';
import {
  cn,
  Dialog,
  WidgetCard,
  widgetListFrame,
  WidgetListRow,
  WidgetPlacementContext,
  WidgetNote,
  widgetRowVariants,
  DialogFrame,
} from '@gruenerator/ui';
import { type ReactNode, useContext, useMemo, useState } from 'react';
import { PiPulse } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { feedItemHref } from '../../../config/groupFeedPresentation';
import { formatRelativeDate } from '../../projectChats';

interface ProjectTimelineProps {
  items: readonly GroupFeedItem[];
  /** Schlüssel der Einträge, die seit dem letzten Besuch neu sind (leer: alles gelesen). */
  newKeys: ReadonlySet<string>;
  /** Alles als gelesen markieren; null, wenn es nichts Neues gibt. */
  onReadAll: (() => void) | null;
  /** Das Neue in einem Chat zusammenfassen; null ohne Chats oder ohne Neues. */
  onSummarize: (() => void) | null;
  /** Die volle Beitragskarte, aufgeklappt an Ort und Stelle. */
  renderPost: (item: GroupFeedItem, onCollapse: () => void) => ReactNode;
}

/**
 * „Aktivität": die neuesten Einträge im Projekt, Neues markiert. Ein Klick auf
 * den Titel öffnet alles im Dialog (wie „Kontext"). Ein Beitrag klappt an Ort
 * und Stelle auf; alles andere öffnet seine Seite.
 */
export function ProjectTimeline({
  items,
  newKeys,
  onReadAll,
  onSummarize,
  renderPost,
}: ProjectTimelineProps) {
  // „Alle“ im Dialog; `post`: dieser Beitrag ist darin schon aufgeklappt.
  const [all, setAll] = useState<{ post: string | null } | null>(null);
  const placement = useContext(WidgetPlacementContext);
  const newCount = newKeys.size;
  const openAll = () => setAll({ post: null });

  const dialog = (
    <Dialog open={all !== null} onOpenChange={(open) => !open && setAll(null)}>
      <DialogFrame
        title="Aktivität"
        description="Alles, was im Projekt passiert ist, neueste zuerst."
        hideDescription
        className="sm:max-w-2xl"
      >
        {items.length === 0 ? (
          <WidgetNote>Noch ist hier nichts passiert.</WidgetNote>
        ) : (
          <TimelineList
            items={items}
            newKeys={newKeys}
            limit={items.length}
            renderPost={renderPost}
            initialPost={all?.post ?? null}
          />
        )}
      </DialogFrame>
    </Dialog>
  );

  if (placement === 'list') {
    return (
      <section aria-label="Aktivität" className={widgetListFrame}>
        <WidgetListRow icon={PiPulse} title="Aktivität" onClick={openAll} />
        {items.length === 0 ? (
          <WidgetNote className="px-5 pb-5">Noch ist hier nichts passiert.</WidgetNote>
        ) : (
          <ul className="m-0 flex list-none flex-col px-5 pt-0 pb-3">
            {timelineEntries(items, newKeys, 3).map(({ item, isNew }) => {
              const href = feedItemHref(item);
              const row = (
                <>
                  <span className="truncate">{item.title}</span>
                  <span className="truncate text-sm text-muted-foreground">
                    {isNew ? 'neu · ' : ''}
                    {timelineSentence(item).lead || 'Geteilt'} von {item.sharedByName ?? 'jemandem'}
                    {item.sharedAt ? ` · ${formatRelativeDate(item.sharedAt)}` : ''}
                  </span>
                </>
              );
              const box =
                'flex w-full min-w-0 flex-col border-none bg-transparent px-0 py-[9px] text-left font-[inherit] text-base text-foreground no-underline';
              return (
                <li key={item.key}>
                  {href && item.kind !== 'post' ? (
                    <Link to={href} className={box}>
                      {row}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAll({ post: item.kind === 'post' ? item.key : null })}
                      className={`${box} cursor-pointer`}
                    >
                      {row}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {dialog}
      </section>
    );
  }

  return (
    <WidgetCard
      icon={PiPulse}
      title="Aktivität"
      onTitle={openAll}
      badge={newCount > 0 ? `${newCount} neu` : null}
    >
      {items.length === 0 ? (
        <WidgetNote>Noch ist hier nichts passiert.</WidgetNote>
      ) : (
        <TimelineList
          items={items}
          newKeys={newKeys}
          limit={placement === 'main' ? 4 : 3}
          renderPost={renderPost}
        />
      )}
      {(onReadAll || onSummarize) && (
        <div className="flex flex-wrap items-center gap-x-md gap-y-1">
          {onReadAll && (
            <button type="button" onClick={onReadAll} className={FOOT}>
              Alles gelesen
            </button>
          )}
          {onSummarize && (
            <button type="button" onClick={onSummarize} className={FOOT}>
              Zusammenfassen
            </button>
          )}
        </div>
      )}
      {dialog}
    </WidgetCard>
  );
}

function TimelineList({
  items,
  newKeys,
  limit,
  renderPost,
  initialPost = null,
}: {
  items: readonly GroupFeedItem[];
  newKeys: ReadonlySet<string>;
  limit: number;
  renderPost: ProjectTimelineProps['renderPost'];
  initialPost?: string | null;
}) {
  const [openPost, setOpenPost] = useState(initialPost);
  const entries = useMemo(() => timelineEntries(items, newKeys, limit), [items, newKeys, limit]);
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {entries.map(({ item, isNew }) => {
        if (openPost === item.key) {
          return (
            <li key={item.key} className="py-1">
              {renderPost(item, () => setOpenPost(null))}
            </li>
          );
        }
        const s = timelineSentence(item);
        const href = feedItemHref(item);
        const sentence = (
          <>
            {s.lead ? `${s.lead} ` : null}
            {s.object ? `„${s.object}“` : null}
            {s.after ? ` ${s.after}` : null}
            {s.object ? ' ' : ''}von {item.sharedByName ?? 'jemandem'}
          </>
        );
        // Die ganze Zeile ist der Klickbereich.
        const open =
          'text-inherit no-underline after:absolute after:inset-0 after:rounded-md after:content-[""]';
        return (
          <li
            key={item.key}
            className={cn(
              widgetRowVariants({
                size: 'lg',
                interactive: item.kind === 'post' || Boolean(href),
              }),
              'relative'
            )}
          >
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700 dark:bg-primary-900 dark:text-primary-100"
            >
              {personInitials(item.sharedByName ?? '?')}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
              {item.kind === 'post' ? (
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setOpenPost(item.key)}
                  className={cn(
                    open,
                    'cursor-pointer border-none bg-transparent p-0 text-left font-[inherit] text-widget leading-snug'
                  )}
                >
                  {sentence}
                </button>
              ) : href ? (
                <Link to={href} className={open}>
                  {sentence}
                </Link>
              ) : (
                <span>{sentence}</span>
              )}
              {s.quote ? (
                <span className="line-clamp-2 text-sm text-muted-foreground">{s.quote}</span>
              ) : null}
            </span>
            <span className="shrink-0 text-right text-sm text-muted-foreground">
              {isNew ? (
                <span className="font-semibold text-primary-700 dark:text-primary-300">
                  neu{item.sharedAt ? ' · ' : ''}
                </span>
              ) : null}
              {item.sharedAt ? formatRelativeDate(item.sharedAt) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const FOOT =
  'min-h-11 cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-widget text-muted-foreground hover:text-foreground';
