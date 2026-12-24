import { type GroupFeedItem, workplaceItems } from '@gruenerator/shared/groups';
import { cn, useContainerWidth } from '@gruenerator/ui';
import { useContext, useId, useRef, useState } from 'react';
import { PiCaretDown, PiSquaresFour } from 'react-icons/pi';

import { IS_GRUENERATOR } from '../../../../../config/product';
import { ProjectAddMenu } from '../../ProjectAddMenu';
import {
  PROJECT_LIST_FRAME,
  ProjectCard,
  ProjectListRow,
  WidgetPlacementContext,
} from '../../ProjectCardHeader';
import { WorkplaceTile } from '../../WorkplaceTile';
import { useProject } from '../ProjectContext';
import { ProjectOptionsMenu } from '../settings/ProjectOptionsMenu';

import { type ProjectWidgetData } from './ProjectWidget';

const TILE_MIN = 150;
/** Mehr als fünf nebeneinander wirkt unruhig, auch wenn der Platz reicht. */
const MAX_PER_ROW = 5;
const EXPANDED_ROWS = 3;
const GAP = 16;
const EMPTY = `Docs, Sheets${IS_GRUENERATOR ? ', Boards, Sharepics und Videos' : ' und Boards'}, an denen ihr gemeinsam arbeitet.`;

/**
 * Widget „Workplace": das gemeinsam Erstellte als Kacheln. Eine Reihe, links mit
 * bis zu fünf, rechts mit zwei, und ausgeklappt mehr; auf dem Handy ein Streifen
 * zum Wischen. Alles steht in der vollen Ansicht (Klick auf den Titel).
 */
export function WorkplaceCard({ data, onOpen }: { data: ProjectWidgetData; onOpen: () => void }) {
  const p = useProject();
  const placement = useContext(WidgetPlacementContext);
  const items = workplaceItems(data.items);

  if (placement === 'list') {
    return (
      <section aria-label="Workplace" className={PROJECT_LIST_FRAME}>
        <ProjectListRow icon={PiSquaresFour} title="Workplace" value={null} onClick={onOpen} />
        {items.length === 0 ? (
          <p className="m-0 px-5 pb-5 text-[15px] text-muted-foreground">{EMPTY}</p>
        ) : (
          <ul className="m-0 flex list-none gap-3 overflow-x-auto px-5 pt-0 pb-5 [scrollbar-width:none]">
            {items.slice(0, 6).map((item) => (
              <li key={item.key} className="w-[132px] shrink-0">
                <WorkplaceTile item={item} size="strip" />
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <ProjectCard
      icon={PiSquaresFour}
      title="Workplace"
      onTitle={onOpen}
      actions={
        <>
          {p.canShare && !p.isSystem && (
            <ProjectAddMenu {...data.addMenuProps} onPickExisting={data.onPickExisting} />
          )}
          {data.toggles && (
            <ProjectOptionsMenu label="Optionen für Workplace" toggle={data.toggles.workplace} />
          )}
        </>
      }
    >
      {items.length === 0 ? (
        <p className="m-0 text-[15px] text-muted-foreground">{EMPTY}</p>
      ) : (
        <TileGrid items={items} columns={placement === 'side' ? 2 : null} />
      )}
    </ProjectCard>
  );
}

/** Eine Reihe, ausklappbar auf `EXPANDED_ROWS` (`columns` fest oder nach Breite). */
function TileGrid({ items, columns }: { items: GroupFeedItem[]; columns: number | null }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const ref = useRef<HTMLUListElement>(null);
  const width = useContainerWidth(ref);
  const perRow =
    columns ?? Math.min(MAX_PER_ROW, Math.max(2, Math.floor((width + GAP) / (TILE_MIN + GAP))));
  return (
    <>
      <ul
        id={listId}
        ref={ref}
        style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`, gap: GAP }}
        className="m-0 grid list-none p-0 pt-1.5"
      >
        {items.slice(0, perRow * (expanded ? EXPANDED_ROWS : 1)).map((item) => (
          <li key={item.key} className="min-w-0">
            <WorkplaceTile item={item} size="widget" />
          </li>
        ))}
      </ul>
      {items.length > perRow && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
          className="mx-auto mt-1 -mb-2 flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-none bg-transparent px-4 font-[inherit] text-[15px] text-muted-foreground hover:bg-background-alt hover:text-foreground"
        >
          {expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}
          <PiCaretDown
            aria-hidden
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none',
              expanded && 'rotate-180'
            )}
          />
        </button>
      )}
    </>
  );
}
