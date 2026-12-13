import { GROUP_PIN_LIMIT } from '@gruenerator/contracts';
import { isPinned, type GroupFeedItem } from '@gruenerator/shared/groups';
import { type ReactNode } from 'react';

import { ContentTile } from '../../ProjectContentsPane';

interface ProjectOverviewProps {
  /** Composer „Neuen Chat im Projekt starten"; null, wo man keinen Chat starten kann. */
  composer: ReactNode | null;
  /** „Neu seit …"; null ohne Lesestand, ohne Neues oder wenn die Aktivität es schon zeigt. */
  newCard: ReactNode | null;
  items: GroupFeedItem[];
  /** Die Widgets des Hauptbereichs, untereinander unter dem Composer. */
  main: ReactNode;
  /** Die Seitenleiste rechts: das feste Widget und die übrigen Widgets. */
  side: ReactNode;
}

/**
 * Startseite des Projekts in zwei Spalten: links Composer, Angeheftetes und die
 * Widgets des Hauptbereichs, rechts die Seitenleiste. Schmal stehen beide
 * untereinander.
 */
export function ProjectOverview({ composer, newCard, items, main, side }: ProjectOverviewProps) {
  const pinned = items.filter(isPinned).slice(0, GROUP_PIN_LIMIT);
  return (
    <div className="flex flex-col gap-lg min-[900px]:flex-row min-[900px]:items-start min-[900px]:gap-xl">
      <div className="flex min-w-0 flex-1 flex-col gap-md">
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
        {main}
      </div>
      <div className="flex min-w-0 flex-col gap-md min-[900px]:w-[340px] min-[900px]:shrink-0">
        {side}
      </div>
    </div>
  );
}
