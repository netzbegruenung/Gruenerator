import { type GroupFeedItem, workplaceItems } from '@gruenerator/shared/groups';
import { useContainerWidth } from '@gruenerator/ui';
import { useContext, useRef } from 'react';
import { PiSquaresFour } from 'react-icons/pi';

import { ProjectAddMenu } from '../../ProjectAddMenu';
import { ProjectCard, ProjectSectionTitle, WidgetPlacementContext } from '../../ProjectCardHeader';
import { WorkplaceTile } from '../../WorkplaceTile';
import { useProject } from '../ProjectContext';

import { type ProjectWidgetData } from './ProjectWidget';

const TILE_MIN = 150;
const GAP = 16;
const EMPTY = 'Docs, Sheets, Boards, Sharepics und Videos, an denen ihr gemeinsam arbeitet.';

/**
 * Widget „Workplace": das gemeinsam Erstellte als Vorschauen. Links zwei Reihen,
 * so breit wie der Platz; rechts vier in zwei Spalten; auf dem Handy ein
 * Streifen zum Wischen.
 */
export function WorkplaceCard({ data, onOpen }: { data: ProjectWidgetData; onOpen: () => void }) {
  const p = useProject();
  const placement = useContext(WidgetPlacementContext);
  const items = workplaceItems(data.items);

  if (placement === 'list') {
    return (
      <section>
        <ProjectSectionTitle title="Workplace" onClick={onOpen} />
        {items.length === 0 ? (
          <p className="m-0 px-4 text-[15px] text-muted-foreground">{EMPTY}</p>
        ) : (
          <ul className="m-0 flex list-none gap-3 overflow-x-auto px-4 pt-1 pb-0 [scrollbar-width:none]">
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
        p.canShare && !p.isSystem ? (
          <ProjectAddMenu {...data.addMenuProps} onPickExisting={data.onPickExisting} />
        ) : null
      }
    >
      {items.length === 0 ? (
        <p className="m-0 text-[15px] text-muted-foreground">{EMPTY}</p>
      ) : (
        <TileGrid items={items} rows={2} columns={placement === 'side' ? 2 : null} />
      )}
    </ProjectCard>
  );
}

/** Volle Reihen: gezeigt wird, was in `rows` Reihen passt (`columns` fest oder nach Breite). */
function TileGrid({
  items,
  rows,
  columns,
}: {
  items: GroupFeedItem[];
  rows: number;
  columns: number | null;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const width = useContainerWidth(ref);
  const perRow = columns ?? Math.max(2, Math.floor((width + GAP) / (TILE_MIN + GAP)));
  return (
    <ul
      ref={ref}
      style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`, gap: GAP }}
      className="m-0 grid list-none p-0 pt-1 pb-2"
    >
      {items.slice(0, perRow * rows).map((item) => (
        <li key={item.key} className="min-w-0">
          <WorkplaceTile item={item} size="widget" />
        </li>
      ))}
    </ul>
  );
}
