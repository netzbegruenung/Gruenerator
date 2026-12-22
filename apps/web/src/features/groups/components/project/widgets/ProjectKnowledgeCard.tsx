import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { useContext } from 'react';
import { PiFiles } from 'react-icons/pi';

import { ProjectAddMenu } from '../../ProjectAddMenu';
import { PROJECT_CARD_FRAME, WidgetPlacementContext } from '../../ProjectCardHeader';
import { ProjectInstructionsCard } from '../../ProjectInstructionsCard';
import { ProjectRecipesCard } from '../../ProjectRecipesCard';
import { useProject } from '../ProjectContext';

import { ProjectSummaryRow } from './ProjectSummaryRow';
import { type ProjectWidgetData } from './ProjectWidget';

interface ProjectKnowledgeCardProps {
  data: ProjectWidgetData;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
}

/**
 * „Anweisungen, Kontext, Rezepte": drei Zeilen einer Karte. Sie bestimmen,
 * womit jeder Chat hier arbeitet; jede Zeile öffnet ihren Dialog.
 */
export function ProjectKnowledgeCard({ data, onDiscuss }: ProjectKnowledgeCardProps) {
  const p = useProject();
  const list = useContext(WidgetPlacementContext) === 'list';
  const canAdd = p.canShare && !p.isSystem;
  const showRecipes = !p.isSystem || p.canShare || data.recipeItems.length > 0;
  return (
    <div
      className={
        list
          ? 'contents'
          : `flex flex-col divide-y divide-grey-100 overflow-hidden dark:divide-grey-800 ${PROJECT_CARD_FRAME}`
      }
    >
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
        count={data.fileItems.length}
        onOpen={data.onOpenContents}
        addMenu={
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
        />
      )}
    </div>
  );
}
