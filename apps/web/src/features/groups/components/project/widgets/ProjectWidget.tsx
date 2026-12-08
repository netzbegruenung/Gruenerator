import { type LandesverbandId, type ProjectSidebarCard } from '@gruenerator/contracts';
import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { Button } from '@gruenerator/ui';
import { type ComponentProps, type ReactNode } from 'react';
import { PiPlus } from 'react-icons/pi';

import { type GroupLink, type GroupMember } from '../../../hooks/useGroups';
import GroupLinksSection from '../../GroupLinksSection';
import { ProjectAddMenu } from '../../ProjectAddMenu';
import { ProjectBoardTasksCard } from '../../ProjectBoardTasksCard';
import { ProjectCloudSourcesCard } from '../../ProjectCloudSourcesCard';
import { ProjectInstructionsCard } from '../../ProjectInstructionsCard';
import { ProjectKnowledgeList } from '../../ProjectKnowledgeList';
import { ProjectMembersCard } from '../../ProjectMembersCard';
import { ProjectMemoryCard } from '../../ProjectMemoryCard';
import { ProjectRecipesCard } from '../../ProjectRecipesCard';
import { ProjectTasksCard } from '../../ProjectTasksCard';
import { useProject } from '../ProjectContext';

/** Was die Widgets aus der Seite brauchen und nicht im Projekt-Kontext steht. */
export interface ProjectWidgetData {
  recipeItems: GroupFeedItem[];
  notebookItems: GroupFeedItem[];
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
}

interface ProjectWidgetProps {
  card: ProjectSidebarCard;
  data: ProjectWidgetData;
  /** ⋮ im Kopf des Widgets (ausblenden, anpassen); null ohne Mitgliedschaft. */
  menu: ReactNode;
  /** Holt ein Element in den Austausch; null: es gibt keinen Austausch. */
  onDiscuss: ((item: GroupFeedItem) => void) | null;
}

/** Ein Widget nach seiner Kennung — dieselbe Darstellung in Seitenleiste und Raster. */
export function ProjectWidget({ card, data, menu, onDiscuss }: ProjectWidgetProps) {
  const p = useProject();
  const canAdd = p.canShare && !p.isSystem;
  switch (card) {
    case 'anweisungen':
      return (
        <ProjectInstructionsCard
          groupId={p.groupId}
          isAdmin={p.isAdmin}
          onSuccessMessage={p.onSuccessMessage}
          onErrorMessage={p.onErrorMessage}
          headerMenu={menu}
        />
      );
    case 'gedaechtnis':
      return <ProjectMemoryCard groupId={p.groupId} headerMenu={menu} />;
    case 'wiederkehrend':
      return <ProjectTasksCard groupId={p.groupId} archived={p.isArchived} headerMenu={menu} />;
    case 'rezepte':
      return (
        <ProjectRecipesCard
          groupId={p.groupId}
          items={data.recipeItems}
          landesverband={data.landesverband}
          canAdd={p.canShare}
          actions={p.shareActions}
          onDiscuss={onDiscuss}
          headerMenu={menu}
        />
      );
    case 'notebooks':
      return (
        <ProjectKnowledgeList
          title="Notebooks"
          emptyText="Noch kein Notebook. Füge mit „+“ eins hinzu, dann können Chats in diesem Projekt darin suchen."
          items={data.notebookItems}
          onUseTemplate={p.onUseTemplate}
          actions={p.shareActions}
          onDiscuss={onDiscuss}
          headerMenu={menu}
          addMenu={
            canAdd ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                aria-label="Notebook hinzufügen"
                title="Notebook hinzufügen"
                onClick={data.onPickExisting}
              >
                <PiPlus aria-hidden />
              </Button>
            ) : null
          }
        />
      );
    case 'aufgaben':
      return (
        <ProjectBoardTasksCard
          groupId={p.groupId}
          canLink={p.isAdmin && !p.isArchived}
          onErrorMessage={p.onErrorMessage}
          headerMenu={menu}
        />
      );
    case 'inhalte':
      return (
        <ProjectKnowledgeList
          items={data.fileItems}
          onUseTemplate={p.onUseTemplate}
          actions={p.shareActions}
          onDiscuss={onDiscuss}
          headerMenu={menu}
          addMenu={
            canAdd ? (
              <ProjectAddMenu
                {...data.addMenuProps}
                compact
                // Kein Anker am Kopf-Knopf hier: der Picker kommt als Dialog.
                onPickExisting={data.onPickExisting}
              />
            ) : null
          }
        />
      );
    case 'cloud':
      return (
        <ProjectCloudSourcesCard
          groupId={p.groupId}
          isAdmin={p.isAdmin}
          archived={p.isArchived}
          headerMenu={menu}
        />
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
            headerMenu={menu}
          />
        </div>
      ) : null;
    case 'mitglieder':
      return (
        <ProjectMembersCard
          members={data.members}
          onShowMembers={data.onShowMembers}
          headerMenu={menu}
        />
      );
  }
}
