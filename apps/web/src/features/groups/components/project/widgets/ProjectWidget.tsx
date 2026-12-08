import { type LandesverbandId, type ProjectSidebarCard } from '@gruenerator/contracts';
import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { type ComponentProps, type ReactNode } from 'react';

import { type GroupLink, type GroupMember } from '../../../hooks/useGroups';
import GroupLinksSection from '../../GroupLinksSection';
import { type ProjectAddMenu } from '../../ProjectAddMenu';
import { ProjectBoardTasksCard } from '../../ProjectBoardTasksCard';
import { ProjectCloudSourcesCard } from '../../ProjectCloudSourcesCard';
import { ProjectMembersCard } from '../../ProjectMembersCard';
import { ProjectMemoryCard } from '../../ProjectMemoryCard';
import { ProjectTasksCard } from '../../ProjectTasksCard';
import { ProjectRecentChats } from '../overview/ProjectRecentChats';
import { useProject } from '../ProjectContext';

/** Was die Widgets aus der Seite brauchen und nicht im Projekt-Kontext steht. */
export interface ProjectWidgetData {
  recipeItems: GroupFeedItem[];
  fileItems: GroupFeedItem[];
  landesverband: LandesverbandId | null | undefined;
  /** Dieselben Einträge wie am Kopf-Knopf „Hinzufügen". */
  addMenuProps: Omit<ComponentProps<typeof ProjectAddMenu>, 'onPickExisting' | 'compact'>;
  /** „Vorhandenes hinzufügen" als Dialog. */
  onPickExisting: () => void;
  links: {
    items: GroupLink[];
    onUpdate: NonNullable<ComponentProps<typeof GroupLinksSection>['onUpdateLink']>;
    onDelete: NonNullable<ComponentProps<typeof GroupLinksSection>['onDeleteLink']>;
    isUpdating: boolean;
  } | null;
  members: GroupMember[];
  onShowMembers: () => void;
  /** Öffnet den Kontext. */
  onOpenContents: () => void;
  /** Das Widget „Aktivität“ (`ProjectTimeline`), je Spalte. */
  activity: (placement: WidgetPlacement) => ReactNode;
}

export type WidgetPlacement = 'main' | 'side';

interface ProjectWidgetProps {
  card: ProjectSidebarCard;
  data: ProjectWidgetData;
  /** Breit im Hauptbereich oder schmal in der Seitenleiste. */
  placement: WidgetPlacement;
}

/** Ein Widget nach seiner Kennung — dieselbe Darstellung in Seitenleiste und Raster. */
export function ProjectWidget({ card, data, placement }: ProjectWidgetProps) {
  const p = useProject();
  switch (card) {
    // Fest im Widget „Projekt“ (`ProjectFixedWidget`), keine eigenen Widgets.
    case 'anweisungen':
    case 'inhalte':
    case 'rezepte':
    case 'notebooks':
      return null;
    case 'aktivitaet':
      return data.activity(placement);
    case 'chats':
      return <ProjectRecentChats groupId={p.groupId} placement={placement} />;
    case 'gedaechtnis':
      return <ProjectMemoryCard groupId={p.groupId} />;
    case 'wiederkehrend':
      return <ProjectTasksCard groupId={p.groupId} archived={p.isArchived} />;
    case 'aufgaben':
      return (
        <ProjectBoardTasksCard
          groupId={p.groupId}
          canLink={p.isAdmin && !p.isArchived}
          onErrorMessage={p.onErrorMessage}
        />
      );
    case 'cloud':
      return (
        <ProjectCloudSourcesCard groupId={p.groupId} isAdmin={p.isAdmin} archived={p.isArchived} />
      );
    case 'links':
      return data.links ? (
        <div id="abschnitt-links" className="scroll-mt-lg">
          <GroupLinksSection
            links={data.links.items}
            isAdmin={p.isAdmin}
            onUpdateLink={data.links.onUpdate}
            onDeleteLink={data.links.onDelete}
            isUpdatingLink={data.links.isUpdating}
          />
        </div>
      ) : null;
    case 'mitglieder':
      return <ProjectMembersCard members={data.members} onShowMembers={data.onShowMembers} />;
  }
}
