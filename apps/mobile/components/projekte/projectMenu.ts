import { type MenuAction } from '@expo/ui/community/menu';
import { type GroupSummary } from '@gruenerator/shared/groups';

import { canLeaveProject, canShareInviteLink } from './settingsRules';

/** Was langes Drücken auf ein Projekt anbietet; leer, wo die Person nichts davon darf. */
export function buildProjectActions(
  group: GroupSummary,
  currentUserId: string | null
): MenuAction[] {
  const isAdmin = group.isAdmin === true;
  return [
    ...(canShareInviteLink(group, isAdmin)
      ? [
          { id: 'invite', title: 'Per E-Mail einladen' },
          { id: 'share', title: 'Einladungslink teilen' },
        ]
      : []),
    ...(isAdmin ? [{ id: 'edit', title: 'Projekt bearbeiten' }] : []),
    ...(canLeaveProject(group, currentUserId)
      ? [{ id: 'leave', title: 'Projekt verlassen', attributes: { destructive: true } }]
      : []),
  ];
}
