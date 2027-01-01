import { DropdownMenuItem, RecipeThumb } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { PiMinusCircle, PiPencilSimple, PiShareNetwork } from 'react-icons/pi';

import { EntryRow } from '../../../components/common/EntryRow';
import { servesPath } from '../../../config/product';
import { useMarketCards } from '../../agentura/hooks/useMarketCards';
import { useMyRecipes } from '../../agentura/hooks/useMyRecipes';
import { sortBy, type MarketItem } from '../../agentura/lib/marketItems';

import { type ProjekteEntry } from './ProjekteEntries';

type RecipeItem = MarketItem & { kind: 'recipe' };

function RecipeRow({
  item,
  actions,
  isMixed,
}: {
  item: RecipeItem;
  actions: ReturnType<ReturnType<typeof useMarketCards>['recipeActions']>;
  isMixed: boolean;
}) {
  const entry = item.entry;
  // Ein leeres Fragment zählt als Inhalt: das Menü nur mit echten Einträgen.
  const menu = [
    actions.onEdit && (
      <DropdownMenuItem key="edit" onClick={actions.onEdit}>
        <PiPencilSimple />
        Bearbeiten
      </DropdownMenuItem>
    ),
    actions.onShare && (
      <DropdownMenuItem key="share" onClick={actions.onShare}>
        <PiShareNetwork />
        Teilen
      </DropdownMenuItem>
    ),
    actions.onRemoveFromLibrary && (
      <DropdownMenuItem key="remove" onClick={actions.onRemoveFromLibrary}>
        <PiMinusCircle />
        Aus meinen Rezepten entfernen
      </DropdownMenuItem>
    ),
  ].filter(Boolean);
  return (
    <EntryRow
      // Without the recipe detail page only one's own recipes open, in the editor.
      {...(servesPath('/agentura/rezept/x')
        ? { href: `/agentura/rezept/${encodeURIComponent(entry.mention)}` }
        : actions.onEdit && {
            href: `/projekte/rezept/${encodeURIComponent(entry.mention)}/bearbeiten`,
          })}
      title={entry.title}
      thumb={<RecipeThumb />}
      detail={[isMixed ? 'Rezept' : null, entry.shareLabel, entry.description]}
      onDelete={actions.onDelete}
      menu={menu.length > 0 ? menu : null}
    />
  );
}

/**
 * „Rezepte" auf `/projekte`: alle Rezepte der Person — auch die ohne
 * Projekt, dazu die in ihre Projekte geteilten und die aus dem Marktplatz
 * hinzugefügten. Die Rezepte eines einzelnen Projekts stehen auf dessen Seite.
 * `shareDialog` muss die Seite zeichnen, die Zeilen öffnen ihn nur.
 */
export function useRecipeEntries(): {
  entries: ProjekteEntry[];
  note: string;
  isPending: boolean;
  shareDialog: ReactNode;
} {
  const recipes = useMyRecipes();
  const { toRecipeItems, asLibrary, recipeActions, shareDialog } = useMarketCards();
  const byTitle = (entries: typeof recipes.own) => sortBy(entries, 'az', (e) => e.title);

  const items = [
    ...toRecipeItems(byTitle(recipes.own)),
    ...toRecipeItems(byTitle(recipes.shared)),
    ...asLibrary(toRecipeItems(byTitle(recipes.added))),
  ].filter((item): item is RecipeItem => item.kind === 'recipe');

  return {
    entries: items.map((item) => ({
      key: `s-${item.entry.id ?? item.entry.mention}`,
      title: item.entry.title,
      render: (isMixed) => (
        <RecipeRow item={item} actions={recipeActions(item)} isMixed={isMixed} />
      ),
    })),
    isPending: !recipes.settled && !recipes.failed,
    // „Noch keine" nur aus einer bestätigt leeren Liste.
    note: recipes.failed
      ? 'Deine Rezepte konnten nicht geladen werden.'
      : !recipes.settled
        ? 'Rezepte werden geladen…'
        : 'Noch keine Rezepte. Ein Rezept hält fest, wie eine Textsorte gelingt – du kannst es allein nutzen oder in Projekte teilen.',
    shareDialog,
  };
}
