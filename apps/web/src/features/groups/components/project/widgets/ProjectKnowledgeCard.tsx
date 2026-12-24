import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { useContext } from 'react';
import { PiFiles, PiUsers } from 'react-icons/pi';

import { ProjectAddMenu } from '../../ProjectAddMenu';
import {
  PROJECT_CARD_ACTION,
  PROJECT_CARD_FRAME,
  WidgetPlacementContext,
} from '../../ProjectCardHeader';
import { ProjectInstructionsCard } from '../../ProjectInstructionsCard';
import { ProjectRecipesCard } from '../../ProjectRecipesCard';
import { useProject } from '../ProjectContext';
import { InviteMenu } from '../ProjectHeader';

import { ProjectSummaryRow } from './ProjectSummaryRow';
import { type ProjectWidgetData } from './ProjectWidget';

interface ProjectKnowledgeCardProps {
  data: ProjectWidgetData;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
}

/**
 * „Mitglieder, Anweisungen, Kontext, Rezepte": die Zeilen einer Karte, jede
 * öffnet ihren Dialog. Das System-Projekt verbirgt seine Mitglieder.
 */
export function ProjectKnowledgeCard({ data, onDiscuss }: ProjectKnowledgeCardProps) {
  const p = useProject();
  const list = useContext(WidgetPlacementContext) === 'list';
  const canAdd = p.canShare && !p.isSystem;
  const showRecipes = !p.isSystem || p.canShare || data.recipeItems.length > 0 || p.isAdmin;
  return (
    <div
      className={
        list
          ? 'contents'
          : `flex flex-col divide-y divide-grey-100 overflow-hidden dark:divide-grey-800 ${PROJECT_CARD_FRAME}`
      }
    >
      {!p.isSystem && (
        <ProjectSummaryRow
          icon={PiUsers}
          title="Mitglieder"
          openLabel="Mitglieder ansehen"
          onOpen={data.onShowMembers}
          action={
            data.invite ? (
              <InviteMenu invite={data.invite}>
                <button type="button" className={PROJECT_CARD_ACTION}>
                  Einladen
                </button>
              </InviteMenu>
            ) : null
          }
        />
      )}
      {!p.isSystem && (
        <ProjectInstructionsCard
          groupId={p.groupId}
          isAdmin={p.isAdmin}
          onSuccessMessage={p.onSuccessMessage}
          onErrorMessage={p.onErrorMessage}
        />
      )}
      <ProjectSummaryRow
        icon={PiFiles}
        title="Kontext"
        openLabel="Kontext ansehen"
        onOpen={data.onOpenContents}
        action={
          canAdd ? (
            <ProjectAddMenu
              {...data.addMenuProps}
              newKinds={[]}
              onPickExisting={data.onPickExisting}
            />
          ) : null
        }
      />
      {showRecipes && (
        <ProjectRecipesCard
          groupId={p.groupId}
          items={data.recipeItems}
          landesverband={data.landesverband}
          canAdd={p.canShare}
          actions={p.shareActions}
          onDiscuss={onDiscuss}
          settings={data.recipeSettings}
        />
      )}
    </div>
  );
}
