import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  isMobileSection,
  mobileWidgetGroups,
  type WidgetColumns,
} from '@gruenerator/shared/groups';
import { type ReactNode } from 'react';

import { WidgetPlacementContext } from '../../ProjectCardHeader';

interface ProjectMobileOverviewProps {
  /** Mitglieder und „Einladen": kein Widget, steht immer oben. */
  people: ReactNode;
  /** Die Widgets der Person. */
  layout: WidgetColumns;
  render: (card: ProjectSidebarCard) => ReactNode;
}

/** Die Übersicht auf dem Handy: dieselben Widgets, reduziert; Zeilen hintereinander bilden eine Liste. */
export function ProjectMobileOverview({ people, layout, render }: ProjectMobileOverviewProps) {
  return (
    <div className="flex flex-col gap-6 pt-2 pb-6">
      {people}
      <WidgetPlacementContext value="list">
        {mobileWidgetGroups(layout).map((group) =>
          isMobileSection(group[0]!) ? (
            <div key={group[0]}>{render(group[0]!)}</div>
          ) : (
            <div
              key={group[0]}
              className="mx-4 overflow-hidden rounded-[20px] bg-secondary-50 py-1 empty:hidden dark:bg-grey-800"
            >
              {group.map((card) => (
                <div key={card} className="contents">
                  {render(card)}
                </div>
              ))}
            </div>
          )
        )}
      </WidgetPlacementContext>
    </div>
  );
}
