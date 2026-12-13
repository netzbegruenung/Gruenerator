import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { PiFiles } from 'react-icons/pi';

import { ProjectAddMenu } from '../../ProjectAddMenu';
import { ProjectInstructionsCard } from '../../ProjectInstructionsCard';
import { ProjectRecipesCard } from '../../ProjectRecipesCard';
import { useProject } from '../ProjectContext';

import { ProjectSummaryRow } from './ProjectSummaryRow';
import { type ProjectWidgetData } from './ProjectWidget';

interface ProjectFixedWidgetProps {
  data: ProjectWidgetData;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
}

/**
 * Das feste Widget „Projekt": Anweisungen, Kontext und Rezepte als Zeilen einer
 * Karte. Sie bestimmen, womit jeder Chat hier arbeitet, deshalb stehen sie
 * immer oben und lassen sich weder ausblenden noch verschieben — anders als
 * die Widgets darunter, die eigenen Inhalt zeigen.
 */
export function ProjectFixedWidget({ data, onDiscuss }: ProjectFixedWidgetProps) {
  const p = useProject();
  const canAdd = p.canShare && !p.isSystem;
  const showRecipes = !p.isSystem || p.canShare || data.recipeItems.length > 0;
  return (
    <div className="flex flex-col divide-y divide-grey-100 overflow-hidden rounded-[20px] bg-card shadow-sm dark:divide-grey-800">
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
              compact
              // Kein Anker am Kopf-Knopf hier: der Picker kommt als Dialog.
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
