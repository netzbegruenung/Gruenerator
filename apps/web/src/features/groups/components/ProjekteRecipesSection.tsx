import {
  Button,
  DropdownMenuItem,
  overviewAction,
  OverviewGrid,
  OverviewIcon,
  OverviewSection,
  WidgetNote,
} from '@gruenerator/ui';
import { PiMinusCircle, PiNotebook, PiPencilSimple, PiPlus, PiShareNetwork } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { OverviewCard } from '../../../components/common/OverviewCard';
import { servesPath } from '../../../config/product';
import { useMarketCards } from '../../agentura/hooks/useMarketCards';
import { useMyRecipes } from '../../agentura/hooks/useMyRecipes';
import { sortBy, type MarketItem } from '../../agentura/lib/marketItems';

/** Drei Reihen; der Rest auf Wunsch. */
const SHOWN = 6;

/**
 * „Rezepte" auf `/projekte`: alle Rezepte der Person — auch die ohne
 * Projekt, dazu die in ihre Projekte geteilten und die aus dem Marktplatz
 * hinzugefügten, als Karten wie die Projekte.
 * Die Rezepte eines einzelnen Projekts stehen auf dessen Seite.
 */
export function ProjekteRecipesSection() {
  const recipes = useMyRecipes();
  const { toRecipeItems, asLibrary, recipeActions, shareDialog } = useMarketCards();
  const byTitle = (entries: typeof recipes.own) => sortBy(entries, 'az', (e) => e.title);

  const items = [
    ...toRecipeItems(byTitle(recipes.own)),
    ...toRecipeItems(byTitle(recipes.shared)),
    ...asLibrary(toRecipeItems(byTitle(recipes.added))),
  ].filter((item): item is MarketItem & { kind: 'recipe' } => item.kind === 'recipe');

  // Wie der Kopf der Grüneratoren-Übersicht: ein Icon-Knopf statt Text.
  const newButton = (
    <Button
      asChild
      variant="ghost"
      size="icon-sm"
      className={`-mr-2 ${overviewAction}`}
      title="Neues Rezept"
    >
      <Link to="/projekte/rezept/neu" aria-label="Neues Rezept">
        <PiPlus aria-hidden className="size-[18px]" />
      </Link>
    </Button>
  );

  return (
    <OverviewSection title="Rezepte" actions={newButton}>
      {items.length > 0 ? (
        <OverviewGrid limit={SHOWN}>
          {items.map((item) => {
            const entry = item.entry;
            const actions = recipeActions(item);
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
              <OverviewCard
                key={`s-${entry.id ?? entry.mention}`}
                // Without the recipe detail page only one's own recipes open, in the editor.
                {...(servesPath('/agentura/rezept/x')
                  ? { href: `/agentura/rezept/${encodeURIComponent(entry.mention)}` }
                  : actions.onEdit && {
                      href: `/projekte/rezept/${encodeURIComponent(entry.mention)}/bearbeiten`,
                    })}
                title={entry.title}
                badge={<OverviewIcon icon={PiNotebook} />}
                detail={[entry.shareLabel, entry.description]}
                onDelete={actions.onDelete}
                menu={menu.length > 0 ? menu : null}
              />
            );
          })}
        </OverviewGrid>
      ) : (
        // „Noch keine" nur aus einer bestätigt leeren Liste.
        <WidgetNote>
          {recipes.failed
            ? 'Deine Rezepte konnten nicht geladen werden.'
            : !recipes.settled
              ? 'Rezepte werden geladen…'
              : 'Noch keine Rezepte. Ein Rezept hält fest, wie eine Textsorte gelingt – du kannst es allein nutzen oder in Projekte teilen.'}
        </WidgetNote>
      )}
      {shareDialog}
    </OverviewSection>
  );
}
