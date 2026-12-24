import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  isMobileSection,
  mobileWidgetGroups,
  type WidgetColumns,
} from '@gruenerator/shared/groups';
import { type ReactNode } from 'react';

import { PROJECT_LIST_FRAME, WidgetPlacementContext } from '../../ProjectCardHeader';

interface ProjectMobileOverviewProps {
  /** Die Widgets der Person. */
  layout: WidgetColumns;
  render: (card: ProjectSidebarCard) => ReactNode;
}

/** Die Übersicht auf dem Handy: dieselben Widgets, reduziert; Zeilen hintereinander bilden eine Liste. */
export function ProjectMobileOverview({ layout, render }: ProjectMobileOverviewProps) {
  return (
    <div className="flex flex-col gap-4 pt-3 pb-8">
      <WidgetPlacementContext value="list">
        {mobileWidgetGroups(layout).map((group) =>
          isMobileSection(group[0]!) ? (
            <div key={group[0]} data-tour={`project-widget-${group[0]}`} className="empty:hidden">
              {render(group[0]!)}
            </div>
          ) : (
            <div key={group[0]} className={`${PROJECT_LIST_FRAME} empty:hidden`}>
              {group.map((card) => (
                <div key={card} data-tour={`project-widget-${card}`} className="contents">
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
