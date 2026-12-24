/**
 * Which recipes belong to which product. Its own module because
 * `skills/index.ts` needs it and must not pull the agent catalogue with it.
 */
import { getInstance, type InstanceId } from '../instances/index.js';
import { getProduct, type ProductId } from '../products/index.js';

type RecipeView = { mention: string; instances?: readonly string[] };

/** A product with an agent allowlist carries only what is released for it. */
export function isRestrictedProduct(productId: ProductId): boolean {
  return getProduct(productId).agentIds !== null;
}

/**
 * A recipe written for a restricted product: every instance it names belongs to
 * one. The general product must not see it at all — not even in its mention
 * lookups, or `@einladung` would block a person's own recipe of that name.
 */
export function isProductRecipe(skill: RecipeView): boolean {
  return (
    skill.instances !== undefined &&
    skill.instances.every((id) => isRestrictedProduct(getInstance(id as InstanceId).product))
  );
}

/**
 * Does this product carry the recipe at all? A restricted product only what
 * names one of its instances, the general product everything else.
 */
export function isSkillOfProduct(skill: RecipeView, productId: ProductId): boolean {
  if (!isRestrictedProduct(productId)) return !isProductRecipe(skill);
  return (
    skill.instances?.some((id) => getInstance(id as InstanceId).product === productId) ?? false
  );
}
