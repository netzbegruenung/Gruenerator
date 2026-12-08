import { GROUP_PIN_LIMIT } from '@gruenerator/contracts';
import { isPinned, type GroupFeedItem } from '@gruenerator/shared/groups';
import { type ReactNode } from 'react';
import { PiCaretRight } from 'react-icons/pi';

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
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 p-0">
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
          <ul className="m-0 flex list-none flex-col gap-[9px] p-0">
            {recent.map((item) => {
              const tab = tabOf(item);
              const go = canGo(tab);
              const row = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-foreground">
                      {item.sharedByName ? `${item.sharedByName}: ` : ''}
                      {item.title}
                    </span>
                    {go && (
                      <span className="text-[13.5px] text-muted-foreground">
                        {PROJECT_TAB_LABELS[tab]}
                      </span>
                    )}
                  </span>
                  {item.sharedAt ? (
                    <span className="shrink-0 text-[13px] text-muted-foreground">
                      {formatRelativeDate(item.sharedAt)}
                    </span>
                  ) : null}
                  {go && <PiCaretRight aria-hidden className="size-4 shrink-0 text-grey-500" />}
                </>
              );
              const box =
                'flex w-full items-center gap-2.5 rounded-[14px] bg-card px-3.5 py-2.5 text-left shadow-[0_2px_8px_rgba(0,0,0,0.05)]';
              return (
                <li key={item.key}>
                  {go ? (
                    <button
                      type="button"
                      onClick={() => onGo(tab)}
                      className={`${box} cursor-pointer border-none font-[inherit] hover:bg-background-alt`}
                    >
                      {row}
                    </button>
                  ) : (
                    <div className={box}>{row}</div>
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
