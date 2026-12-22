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

import { AustauschCard } from './AustauschCard';
import { ProjectKnowledgeCard } from './ProjectKnowledgeCard';
import { WorkplaceCard } from './WorkplaceCard';

/** Was die Widgets aus der Seite brauchen und nicht im Projekt-Kontext steht. */
export interface ProjectWidgetData {
  /** Alles, was im Projekt geteilt ist. */
  items: GroupFeedItem[];
  recipeItems: GroupFeedItem[];
  /** Kontext für Chats: Dateien, Texte, Notebooks … */
  fileItems: GroupFeedItem[];
  landesverband: LandesverbandId | null | undefined;
  addMenuProps: Omit<
    ComponentProps<typeof ProjectAddMenu>,
    'onPickExisting' | 'trigger' | 'newKinds'
  >;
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
  onOpenWorkplace: () => void;
  onOpenTasks: () => void;
  austausch: Omit<ComponentProps<typeof AustauschCard>, 'items'>;
  /** Holt ein Element in den Austausch; null: es gibt keinen. */
  onDiscuss: ((item: GroupFeedItem) => void) | null;
  /** Das Widget „Aktivität“ (`ProjectTimeline`). */
  activity: ReactNode;
}

/** Ein Widget nach seiner Kennung; wo es steht, liest es aus `WidgetPlacementContext`. */
export function ProjectWidget({
  card,
  data,
}: {
  card: ProjectSidebarCard;
  data: ProjectWidgetData;
}) {
  const p = useProject();
  switch (card) {
    // Zeilen von `projektwissen`, keine eigenen Widgets (`availableWidgets`).
    case 'anweisungen':
    case 'inhalte':
    case 'rezepte':
    case 'notebooks':
      return null;
    case 'workplace':
      return <WorkplaceCard data={data} onOpen={data.onOpenWorkplace} />;
    case 'projektwissen':
      return <ProjectKnowledgeCard data={data} onDiscuss={data.onDiscuss} />;
    case 'austausch':
      return <AustauschCard items={data.items} {...data.austausch} />;
    case 'aktivitaet':
      return data.activity;
    case 'chats':
      return <ProjectRecentChats groupId={p.groupId} />;
    case 'gedaechtnis':
      return <ProjectMemoryCard groupId={p.groupId} />;
    case 'wiederkehrend':
      return <ProjectTasksCard groupId={p.groupId} archived={p.isArchived} />;
    case 'aufgaben':
      return (
        <ProjectBoardTasksCard
          groupId={p.groupId}
          canLink={p.isAdmin && !p.isArchived}
          onOpen={data.onOpenTasks}
          onErrorMessage={p.onErrorMessage}
        />
      );
    case 'cloud':
      return (
        <ProjectCloudSourcesCard groupId={p.groupId} isAdmin={p.isAdmin} archived={p.isArchived} />
      );
    case 'links':
      return data.links ? (
        <GroupLinksSection
          links={data.links.items}
          isAdmin={p.isAdmin}
          onUpdateLink={data.links.onUpdate}
          onDeleteLink={data.links.onDelete}
          isUpdatingLink={data.links.isUpdating}
        />
      ) : null;
    case 'mitglieder':
      return <ProjectMembersCard members={data.members} onShowMembers={data.onShowMembers} />;
  }
}
