import {
  type GroupFeedItem,
  personInitials,
  timelineEntries,
  timelineSentence,
} from '@gruenerator/shared/groups';
import { cn, Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { type ReactNode, useContext, useMemo, useState } from 'react';
import { PiPulse } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { feedItemHref } from '../../../config/groupFeedPresentation';
import { ProjectCard, ProjectSectionTitle, WidgetPlacementContext } from '../../ProjectCardHeader';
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
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl sm:rounded-[24px]">
        <div className="px-lg pt-lg pb-sm">
          <DialogTitle className="m-0 text-2xl font-semibold">Aktivität</DialogTitle>
          <DialogDescription className="sr-only">
            Alles, was im Projekt passiert ist, neueste zuerst.
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-md pb-lg">
          {items.length === 0 ? (
            <p className="m-0 px-1.5 text-sm text-muted-foreground">
              Noch ist hier nichts passiert.
            </p>
          ) : (
            <TimelineList
              items={items}
              newKeys={newKeys}
              limit={items.length}
              renderPost={renderPost}
              initialPost={all?.post ?? null}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );

  if (placement === 'list') {
    return (
      <section>
        <ProjectSectionTitle title="Aktivität" onClick={openAll} />
        {items.length === 0 ? (
          <p className="m-0 px-4 text-[15px] text-muted-foreground">
            Noch ist hier nichts passiert.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col px-4 py-0">
            {timelineEntries(items, newKeys, 3).map(({ item, isNew }) => {
              const href = feedItemHref(item);
              const row = (
                <>
                  <span className="truncate font-bold">{item.title}</span>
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
    <ProjectCard
      icon={PiPulse}
      title="Aktivität"
      onTitle={openAll}
      badge={newCount > 0 ? `${newCount} neu` : null}
    >
      {items.length === 0 ? (
        <p className="m-0 text-[15px] text-muted-foreground">Noch ist hier nichts passiert.</p>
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
    </ProjectCard>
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
            {s.object ? <span className="font-semibold">„{s.object}“</span> : null}
            {s.after ? ` ${s.after}` : null}
            {s.object ? ' ' : ''}von{' '}
            <span className="font-semibold">{item.sharedByName ?? 'jemandem'}</span>
          </>
        );
        // Die ganze Zeile ist der Klickbereich.
        const open =
          'text-inherit no-underline after:absolute after:inset-0 after:rounded-[12px] after:content-[""]';
        return (
          <li
            key={item.key}
            className={cn(
              'relative -mx-2 flex min-h-14 items-center gap-3 rounded-[12px] px-2 py-2',
              (href || item.kind === 'post') && 'hover:bg-background-alt'
            )}
          >
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700 dark:bg-primary-900 dark:text-primary-100"
            >
              {personInitials(item.sharedByName ?? '?')}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[15px] leading-snug">
              {item.kind === 'post' ? (
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setOpenPost(item.key)}
                  className={cn(
                    open,
                    'cursor-pointer border-none bg-transparent p-0 text-left font-[inherit] text-[15px] leading-snug'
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
                <span className="line-clamp-2 text-[13.5px] text-muted-foreground">{s.quote}</span>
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
  'min-h-11 cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[15px] font-semibold text-primary-700 hover:underline dark:text-primary-300';
