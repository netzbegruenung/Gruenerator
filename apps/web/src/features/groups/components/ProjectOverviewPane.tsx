import { GROUP_PIN_LIMIT } from '@gruenerator/contracts';
import { isPinned, type GroupFeedItem } from '@gruenerator/shared/groups';
import { cn } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { PiCaretRight } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { feedItemHref } from '../config/groupFeedPresentation';

import { ContentTile } from './ProjectContentsPane';
import { PROJECT_TAB_LABELS, type ProjectTab } from './projectView';
import { formatRelativeDate } from './SpaceChatsSection';

const RECENT_SHOWN = 5;

interface ProjectOverviewPaneProps {
  /** Composer „Neuen Chat im Projekt starten"; null, wo man keinen Chat starten kann. */
  composer: ReactNode | null;
  /** „Neu seit …"; null ohne Lesestand oder ohne Neues. */
  newCard: ReactNode | null;
  items: GroupFeedItem[];
  canGo: (tab: ProjectTab) => boolean;
  onGo: (tab: ProjectTab) => void;
  /** Öffnet einen Beitrag aufgeklappt im Austausch. */
  onOpenPost: (shareId: string) => void;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * Startseite des Projekts: nur Auszüge, jeder Block führt in seinen Reiter.
 * So bleibt sie kurz, auch wenn viel passiert ist.
 */
export function ProjectOverviewPane({
  composer,
  newCard,
  items,
  canGo,
  onGo,
  onOpenPost,
}: ProjectOverviewPaneProps) {
  const pinned = items.filter(isPinned).slice(0, GROUP_PIN_LIMIT);
  const recent = [...items]
    .sort((a, b) => time(b.sharedAt) - time(a.sharedAt))
    .slice(0, RECENT_SHOWN);
  const tabOf = (item: GroupFeedItem): ProjectTab =>
    item.kind === 'post' ? 'austausch' : 'inhalte';

  return (
    <div className="flex flex-col gap-md">
      {composer}
      {newCard}
      {pinned.length > 0 && (
        <section aria-labelledby="projekt-angeheftet" className="flex flex-col gap-sm">
          <h2 id="projekt-angeheftet" className="m-0 text-[15px] font-semibold">
            Angeheftet
          </h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-md p-0">
            {pinned.map((item) => (
              <li key={item.key}>
                <ContentTile item={item} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {recent.length > 0 && (
        <section aria-labelledby="projekt-zuletzt" className="flex flex-col gap-sm">
          <h2 id="projekt-zuletzt" className="m-0 text-[15px] font-semibold">
            Zuletzt im Projekt
          </h2>
          <ul className="m-0 flex list-none flex-col gap-md p-0">
            {recent.map((item) => {
              const tab = tabOf(item);
              const href = feedItemHref(item);
              const shareId = item.kind === 'post' ? (item.share?.shareId ?? null) : null;
              const title = (
                <span className="block truncate text-[15px] font-semibold text-foreground">
                  {item.sharedByName ? `${item.sharedByName}: ` : ''}
                  {item.title}
                </span>
              );
              // Die ganze Zeile öffnet das Element (Beitrag: aufgeklappt im
              // Austausch); der Reitername darunter führt in den Reiter.
              const open =
                'text-inherit no-underline after:absolute after:inset-0 after:content-[""]';
              return (
                <li
                  key={item.key}
                  className={cn(
                    'relative flex items-center gap-3 rounded-[20px] bg-card px-4 py-3 shadow-sm',
                    (href || shareId) && 'hover:bg-background-alt'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    {href ? (
                      <Link to={href} className={open}>
                        {title}
                      </Link>
                    ) : shareId ? (
                      <button
                        type="button"
                        onClick={() => onOpenPost(shareId)}
                        className={cn(
                          open,
                          'block w-full cursor-pointer border-none bg-transparent p-0 text-left font-[inherit]'
                        )}
                      >
                        {title}
                      </button>
                    ) : (
                      title
                    )}
                    {canGo(tab) && (
                      <button
                        type="button"
                        onClick={() => onGo(tab)}
                        className="relative z-[1] cursor-pointer border-none bg-transparent p-0 font-[inherit] text-[13.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      >
                        {PROJECT_TAB_LABELS[tab]}
                      </button>
                    )}
                  </span>
                  {item.sharedAt ? (
                    <span className="shrink-0 text-[13px] text-muted-foreground">
                      {formatRelativeDate(item.sharedAt)}
                    </span>
                  ) : null}
                  {(href || shareId) && (
                    <PiCaretRight aria-hidden className="size-4 shrink-0 text-grey-500" />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
