import { type GroupFeedItem, personInitials } from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { PiPulse } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { feedItemHref } from '../../../config/groupFeedPresentation';
import { formatRelativeDate } from '../../SpaceChatsSection';

import { timelineDays, timelineSentence } from './timeline';

const SHOWN = 4;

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
  /** Wie viele Einträge zuerst stehen (Hauptbereich mehr als Seitenleiste). */
  shown?: number;
}

/**
 * „Neu im Projekt": was im Projekt passiert ist, nach Tagen, Neues markiert.
 * Ein Beitrag klappt hier auf; alles andere öffnet seine Seite.
 */
export function ProjectTimeline({
  items,
  newKeys,
  onReadAll,
  onSummarize,
  renderPost,
  shown = SHOWN,
}: ProjectTimelineProps) {
  const titleId = useId();
  const [limit, setLimit] = useState(shown);
  const [openPost, setOpenPost] = useState<string | null>(null);
  const days = useMemo(() => timelineDays(items, newKeys, limit), [items, newKeys, limit]);
  const newCount = newKeys.size;

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-sm rounded-[20px] bg-card px-4 py-3.5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-xs">
        <h2 id={titleId} className="m-0 flex items-center gap-sm text-[15px] font-semibold">
          <PiPulse aria-hidden className="size-5 shrink-0 text-primary-600 dark:text-primary-400" />
          Aktivität
        </h2>
        {newCount > 0 && (
          <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-800 dark:bg-primary-900 dark:text-primary-100">
            {newCount} neu
          </span>
        )}
      </div>
      {days.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">Noch ist hier nichts passiert.</p>
      ) : (
        days.map((day) => (
          <div key={day.label} className="flex flex-col gap-1">
            <h3 className="m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {day.label}
            </h3>
            <ul className="m-0 flex list-none flex-col p-0">
              {day.entries.map(({ item, isNew }) => {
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
                    <span className="font-semibold">{item.sharedByName ?? 'Jemand'}</span> {s.verb}
                    {s.object ? (
                      <>
                        {' '}
                        <span className="font-semibold">„{s.object}“</span>
                      </>
                    ) : null}
                    {s.after ? ` ${s.after}` : null}
                  </>
                );
                // Die ganze Zeile ist der Klickbereich.
                const open =
                  'text-inherit no-underline after:absolute after:inset-0 after:rounded-[12px] after:content-[""]';
                return (
                  <li
                    key={item.key}
                    className={cn(
                      'relative flex gap-2.5 rounded-[12px] px-1.5 py-2',
                      (href || item.kind === 'post') && 'hover:bg-background-alt'
                    )}
                  >
                    <span
                      aria-hidden
                      className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary-50 text-[11px] font-semibold text-primary-700 dark:bg-primary-900 dark:text-primary-100"
                    >
                      {personInitials(item.sharedByName ?? '?')}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[14px] leading-snug">
                      {item.kind === 'post' ? (
                        <button
                          type="button"
                          aria-expanded={false}
                          onClick={() => setOpenPost(item.key)}
                          className={cn(
                            open,
                            'cursor-pointer border-none bg-transparent p-0 text-left font-[inherit] text-[14px] leading-snug'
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
                        <span className="line-clamp-2 text-[13.5px] text-muted-foreground">
                          {s.quote}
                        </span>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {item.sharedAt ? formatRelativeDate(item.sharedAt) : null}
                        {isNew ? (
                          <span className="font-semibold text-primary-700 dark:text-primary-300">
                            {item.sharedAt ? ' · ' : ''}neu
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
      {(onReadAll || onSummarize || items.length > limit) && (
        <div className="flex flex-wrap items-center gap-x-md gap-y-1 border-t border-grey-200 pt-2 dark:border-grey-700">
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
          {items.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + shown)}
              className={cn(FOOT, 'ml-auto')}
            >
              Ältere anzeigen
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const FOOT =
  'min-h-[34px] cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[13.5px] font-semibold text-primary-700 hover:underline dark:text-primary-300';
