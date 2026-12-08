import { type ProjectOverviewLayout, GROUP_PIN_LIMIT } from '@gruenerator/contracts';
import { isPinned, type GroupFeedItem } from '@gruenerator/shared/groups';
import { type ReactNode } from 'react';

import { ContentTile } from '../../ProjectContentsPane';
import { type ProjectTab } from '../projectView';

const RECENT_SHOWN = 5;

interface ProjectOverviewProps {
  layout: ProjectOverviewLayout;
  /** Composer „Neuen Chat im Projekt starten"; null, wo man keinen Chat starten kann. */
  composer: ReactNode | null;
  items: GroupFeedItem[];
  canGo: (tab: ProjectTab) => boolean;
  onGo: (tab: ProjectTab) => void;
  /** Die Widgets, als Spalte (Karten) oder als Raster (Zeitleiste). */
  widgets: (layout: 'column' | 'grid') => ReactNode;
  /** Karten: „Neu seit …" über den Karten; null ohne Lesestand oder ohne Neues. */
  newCard: ReactNode | null;
  /** Karten: ein Element als volle Karte, wie im Austausch. */
  renderCard: (item: GroupFeedItem) => ReactNode;
  /** Zeitleiste: „Neu im Projekt" in der rechten Spalte. */
  timeline: ReactNode;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * Startseite des Projekts, in einem von zwei Aufbauten (je Person wählbar):
 * - Karten: die letzten Elemente als volle Karten, die Widgets rechts daneben.
 * - Zeitleiste: die Widgets als Raster unter dem Composer, rechts „Neu im Projekt".
 * Schmal stehen die Spalten untereinander: Composer, Neues, Widgets.
 */
export function ProjectOverview({
  layout,
  composer,
  items,
  canGo,
  onGo,
  widgets,
  newCard,
  renderCard,
  timeline,
}: ProjectOverviewProps) {
  const pinned = items.filter(isPinned).slice(0, GROUP_PIN_LIMIT);
  const pinnedSection =
    pinned.length > 0 ? (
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
    ) : null;

  if (layout === 'zeitleiste') {
    return (
      // DOM-Reihenfolge = schmale Reihenfolge; breit rückt die Zeitleiste nach rechts
      // über beide Zeilen, die Widgets bleiben links unter dem Composer.
      <div className="grid gap-lg min-[900px]:grid-cols-[minmax(0,1fr)_340px] min-[900px]:grid-rows-[auto_1fr] min-[900px]:items-start min-[900px]:gap-x-xl">
        <div className="flex min-w-0 flex-col gap-md min-[900px]:col-start-1 min-[900px]:row-start-1">
          {composer}
          {pinnedSection}
        </div>
        <div className="min-w-0 min-[900px]:col-start-2 min-[900px]:row-span-2 min-[900px]:row-start-1">
          {timeline}
        </div>
        <div className="min-w-0 min-[900px]:col-start-1 min-[900px]:row-start-2">
          {widgets('grid')}
        </div>
      </div>
    );
  }

  const recent = [...items]
    .sort((a, b) => time(b.sharedAt) - time(a.sharedAt))
    .slice(0, RECENT_SHOWN);
  // „Alle ansehen" führt dorthin, wo alles steht: in den Austausch, sonst zu den Inhalten.
  const allTab: ProjectTab | null = canGo('austausch')
    ? 'austausch'
    : canGo('inhalte')
      ? 'inhalte'
      : null;

  return (
    <div className="flex flex-col gap-lg min-[900px]:flex-row min-[900px]:items-start min-[900px]:gap-xl">
      <div className="flex min-w-0 flex-1 flex-col gap-md">
        {composer}
        {newCard}
        {pinnedSection}
        {recent.length > 0 && (
          <section aria-labelledby="projekt-zuletzt" className="flex flex-col gap-sm">
            <div className="flex items-baseline justify-between gap-xs">
              <h2 id="projekt-zuletzt" className="m-0 text-[15px] font-semibold">
                Zuletzt im Projekt
              </h2>
              {allTab && (
                <button
                  type="button"
                  onClick={() => onGo(allTab)}
                  className="min-h-[34px] cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[13.5px] font-semibold text-primary-700 hover:underline dark:text-primary-300"
                >
                  Alle ansehen
                </button>
              )}
            </div>
            <ul className="m-0 flex list-none flex-col gap-md p-0">
              {recent.map((item) => (
                <li key={item.key}>{renderCard(item)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-md min-[900px]:w-[340px] min-[900px]:shrink-0">
        {widgets('column')}
      </div>
    </div>
  );
}
