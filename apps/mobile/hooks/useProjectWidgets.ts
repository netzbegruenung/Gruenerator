import { availableWidgets, useProjectWidgetLayout } from '@gruenerator/shared/groups';

import { useHasProjectCalendar } from '../components/meetings/useCalendar';
import { useNoticeStore } from '../stores/noticeStore';

import { type ProjectPageData } from './useProjectPage';
import { useScheduledTasksEnabled } from './useScheduledTasksEnabled';

/** Die Widgets eines Projekts, wie die Person sie angeordnet hat: dieselbe Regel wie im Web. */
export function useProjectWidgets(project: ProjectPageData) {
  const { group, membership } = project;
  const hasRecurring = useScheduledTasksEnabled();
  const hasCalendar = useHasProjectCalendar(project.isSystem);
  const notice = useNoticeStore((s) => s.show);
  return useProjectWidgetLayout({
    groupId: project.id,
    available: availableWidgets({
      isSystem: project.isSystem,
      // Ohne Board gibt es für Admins trotzdem ein Widget (im Web verknüpfen sie dort eins);
      // fehlte es hier, nähme es das nächste Speichern auch im Web von der Seite.
      hasTasks: !!project.taskBoard?.board || (project.isAdmin && !project.isArchived),
      hasChats: project.showChats,
      hasLinks: (group?.links?.length ?? 0) > 0,
      hasAustausch: project.hasAustausch,
      hasRecurring,
      hasCalendar,
    }),
    savedHidden: membership?.hidden_sidebar_cards,
    savedOrder: membership?.widget_order,
    savedMain: membership?.main_widgets,
    projectDefault: group?.default_widget_layout,
    onErrorMessage: (message) => notice('error', message),
  });
}
