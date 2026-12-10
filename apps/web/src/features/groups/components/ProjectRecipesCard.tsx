import { type LandesverbandId } from '@gruenerator/contracts';
import {
  SKILL_SLIMS,
  landesverbandRecipeMentions,
  landesverbandTitle,
} from '@gruenerator/shared/agents';
import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { lazy, Suspense, useState } from 'react';
import { PiNotebook, PiX } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { KnowledgeRow } from './KnowledgeRow';
import { ProjectSummaryRow } from './project/widgets/ProjectSummaryRow';
import { PROJECT_CARD_ACTION } from './ProjectCardHeader';
import { type ShareActions } from './shareActions';

import { useAuthStore } from '@/stores/authStore';

// Erst beim ersten Öffnen geladen: Editor, Icon-Auswahl und Beispiel-Analyse
// gehören nicht in das Bundle jeder Projektseite.
const RecipeDialog = lazy(() =>
  import('../../agentura/recipes/RecipeDialog').then((m) => ({
    default: m.RecipeDialog,
  }))
);

/** Welcher Rezept-Dialog offen ist: anlegen oder ein eigenes bearbeiten. */
type RecipeDialogState = { kind: 'create' } | { kind: 'edit'; mention: string };

interface ProjectRecipesCardProps {
  groupId: string;
  /** Rezepte dieses Projekts (Feed-Einträge der Art `recipe`). */
  items: GroupFeedItem[];
  /** Darf die Person hier etwas ablegen? Sonst kein „+ Rezept". */
  canAdd: boolean;
  actions: ShareActions | null;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
  /** Der Landesverband des Projekts: seine Rezepte gelten hier von selbst. */
  landesverband?: LandesverbandId | null | undefined;
}

/**
 * „Rezepte": die ins Projekt geteilten Rezepte. Chats im Projekt laden sie
 * vorab (`services/groups/projectRecipes.ts`). Wie der Kontext eine Zeile mit
 * Zahl; die Liste öffnet sich im Dialog. „Hinzufügen" legt im Dialog ein neues
 * an und teilt es gleich hierher; ein Rezept gehört aber der Person und bleibt
 * auch ohne Projekt bestehen.
 */
export function ProjectRecipesCard({
  groupId,
  items,
  canAdd,
  actions,
  onDiscuss,
  landesverband,
}: ProjectRecipesCardProps) {
  const [dialog, setDialog] = useState<RecipeDialogState | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const userId = useAuthStore((st) => st.user?.id ?? null);
  // Was das Projekt über seinen Landesverband mitbringt (`streamContext.ts`):
  // nicht geteilt, also auch nicht zu entfernen — nur sichtbar machen.
  const shared = new Set(items.map((i) => i.slug));
  const lvRecipes = landesverbandRecipeMentions(landesverband)
    .filter((mention) => !shared.has(mention))
    .flatMap((mention) => {
      const skill = SKILL_SLIMS.find((s) => s.mention === mention);
      return skill ? [{ mention, title: skill.title }] : [];
    });
  const lvTitle = landesverband ? landesverbandTitle(landesverband) : null;
  const addButton = canAdd ? (
    <button
      type="button"
      aria-label="Rezept hinzufügen"
      onClick={() => setDialog({ kind: 'create' })}
      className={PROJECT_CARD_ACTION}
    >
      Hinzufügen
    </button>
  ) : null;
  return (
    <>
      <ProjectSummaryRow
        icon={PiNotebook}
        title="Rezepte"
        openLabel="Rezepte ansehen"
        count={items.length + lvRecipes.length}
        onOpen={() => setListOpen(true)}
        addMenu={addButton}
      />
      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl sm:rounded-[24px]"
        >
          <div className="flex items-center gap-xs px-lg pt-lg pb-sm">
            <DialogTitle className="m-0 min-w-0 flex-1 text-2xl font-semibold">Rezepte</DialogTitle>
            <DialogDescription className="sr-only">
              Rezepte, die Chats in diesem Projekt vorab laden.
            </DialogDescription>
            {addButton}
            <button
              type="button"
              onClick={() => setListOpen(false)}
              aria-label="Schließen"
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] border-none bg-transparent text-foreground hover:bg-muted"
            >
              <PiX aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto px-md pb-lg">
            {items.length === 0 && lvRecipes.length === 0 && (
              <p className="m-0 py-xl text-center text-[15px] text-muted-foreground">
                Noch keine Rezepte im Projekt.
              </p>
            )}
            {items.length > 0 && (
              <ul className="m-0 flex list-none flex-col p-0">
                {items.map((item) => {
                  // Ein geteiltes eigenes Rezept ist ein Verweis auf die Zeile der
                  // teilenden Person — nur sie darf es ändern, Projekt-Admins nicht.
                  // Mitgelieferte Rezepte (`system_recipes`) teilt man, besitzt sie
                  // aber nicht: dort sagt `sharedById` nichts über das Ändern.
                  const editMention =
                    item.contentType === 'user_text_forms' && userId && item.sharedById === userId
                      ? item.slug
                      : null;
                  return (
                    <KnowledgeRow
                      key={item.key}
                      item={item}
                      onUseTemplate={() => {}}
                      actions={actions}
                      onDiscuss={onDiscuss}
                      onEdit={
                        editMention ? () => setDialog({ kind: 'edit', mention: editMention }) : null
                      }
                      hideKind
                    />
                  );
                })}
              </ul>
            )}
            {lvRecipes.length > 0 && (
              <p className="m-0 text-sm text-muted-foreground">
                {`Vom Landesverband ${lvTitle ?? ''}: `}
                {lvRecipes.map((recipe, i) => (
                  <span key={recipe.mention}>
                    {i > 0 && ', '}
                    <Link
                      to={`/agentura/rezept/${encodeURIComponent(recipe.mention)}`}
                      className="text-primary-600 hover:underline dark:text-primary-400"
                    >
                      {recipe.title}
                    </Link>
                  </span>
                ))}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {dialog !== null && (
        <Suspense fallback={null}>
          <RecipeDialog
            open
            onOpenChange={(open) => !open && setDialog(null)}
            projectId={groupId}
            mention={dialog.kind === 'edit' ? dialog.mention : null}
          />
        </Suspense>
      )}
    </>
  );
}
