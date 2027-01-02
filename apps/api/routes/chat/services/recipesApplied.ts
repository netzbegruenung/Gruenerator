import type { RecipeUsed } from '@gruenerator/contracts';

interface RecipeSink {
  send(event: 'recipes_applied', payload: { recipes: RecipeUsed[] }): void;
}

/**
 * Tells the client which recipes are in the prompt (`recipes_applied`), so the
 * answer can name them while it is being written. `done.metadata.recipesUsed`
 * says the same at the end and stays for shipped clients.
 *
 * Callers hand over the full list whenever it may have changed; an unchanged
 * list is not sent again. Nothing applied means no event.
 */
export function createRecipeAnnouncer(
  sse: RecipeSink
): (recipes: readonly RecipeUsed[] | null | undefined) => void {
  let announced = '';
  return (recipes) => {
    if (!recipes?.length) return;
    const key = JSON.stringify(recipes.map((r) => [r.mention, r.id ?? null]));
    if (key === announced) return;
    announced = key;
    sse.send('recipes_applied', { recipes: [...recipes] });
  };
}
