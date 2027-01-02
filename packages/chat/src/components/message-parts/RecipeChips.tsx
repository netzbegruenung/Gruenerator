import { memo } from 'react';

import { agentsList, defaultAgentRecipes } from '../../lib/agents';
import { fallbackSkillIcon } from '../../lib/skillIcons';

import { SkillBadge } from './SkillBadge';

import type { RecipeUsed } from '@gruenerator/contracts';

/**
 * The recipes that shaped an answer, as reported by the server. The title comes
 * from there too; the catalogue only lends icon and colour.
 */
export const RecipeChips = memo(function RecipeChips({
  recipes,
}: {
  recipes: readonly RecipeUsed[];
}) {
  return (
    <>
      <span className="sr-only">Rezept:</span>
      {recipes.map((recipe) => {
        const skill =
          recipe.source === 'user'
            ? undefined
            : (agentsList.find((s) => s.mention === recipe.mention) ??
              defaultAgentRecipes.find((s) => s.mention === recipe.mention));
        return (
          <SkillBadge
            key={recipe.id ?? recipe.mention}
            avatar={skill?.avatar ?? ''}
            icon={skill?.icon ?? fallbackSkillIcon}
            title={recipe.title}
            backgroundColor={skill?.backgroundColor ?? 'var(--primary)'}
          />
        );
      })}
    </>
  );
});
