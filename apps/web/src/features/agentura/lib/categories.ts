import type { AgenturaCategoryKey } from '@gruenerator/shared/agents';

/**
 * Web's icon layer over the shared shelf registry.
 *
 * The shelves themselves — key, label, description, order — live in
 * `@gruenerator/shared/agents` so that mobile and the docs generator can read
 * them. Only the `react-icons` bindings stay here: they are web-only by
 * construction, and shipping `IconType` through shared would drag react-icons
 * into the Metro bundle.
 */
export {
  AGENTURA_TYPE_LABELS,
  AGENTURA_TYPE_VALUES,
  DEFAULT_CATEGORY,
  DEFAULT_TYPE,
  agenturaCategoriesForPlatform,
  SKILL_CATEGORY_LABELS,
  SKILL_CATEGORY_ORDER,
  SORT_LABELS,
  SORT_VALUES,
  type AgenturaCategory,
  type AgenturaCategoryKey,
  type AgenturaSort,
  type AgenturaType,
} from '@gruenerator/shared/agents';
