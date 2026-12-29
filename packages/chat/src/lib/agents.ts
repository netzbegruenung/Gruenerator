import {
  DEFAULT_SYSTEM_AGENT_ID,
  SKILLS,
  isProductRecipe,
  isUserFacingSkill,
  getSystemAgent,
  getVisibleSystemAgentsForLocale,
  isAdminVisibleAgent,
  resolveSkillMention,
  type Skill,
  type SkillIcon,
} from '@gruenerator/shared/agents';
import { isSkillAbsorbedByMention } from '@gruenerator/shared/chat-intents';

import { getHiddenAgentIdentifiers } from './hiddenAgentsState';
import { getMentionInstance } from './instanceState';
import { resolveSkillIcon } from './skillIcons';

export {
  SKILL_CATEGORY_LABELS,
  type Agent as AgentConfig,
  type Skill as AgentListItem,
  type SkillCategory,
} from '@gruenerator/shared/agents';

type ResolvedSkill = Skill & { icon: SkillIcon };

// Drop skills whose owning agent is hidden from inventory (e.g. a Landesverband
// turned off via `enabled: false` hides its presse-/insta-<lv> skills). The
// generated SKILLS carry no agent metadata, so resolve the agent by identifier.
// Resolution maps in `skills/index.ts` are untouched, so historical `/presse-<lv>`
// mentions still resolve.
export const agentsList: ResolvedSkill[] = SKILLS.filter(
  (skill) =>
    isUserFacingSkill(skill) && getSystemAgent(skill.identifier)?.hiddenFromInventory !== true
).map((skill) => ({
  ...skill,
  icon: resolveSkillIcon(skill.iconKey),
}));

/**
 * `agentsList` ohne Rezepte, die eine Werkzeug-Erwähnung bereits anbietet
 * (`@bundestag` → `bundestagsrecherche`). Für Listen und Auswahl; Auflösung
 * (`resolveMentionable`, Detailseiten) bleibt auf `agentsList`.
 */
export const listedAgentsList: ResolvedSkill[] = agentsList.filter(
  (skill) => !isSkillAbsorbedByMention(skill.mention)
);

/**
 * The default agent is in no inventory, so its recipes are in no list. A link (`/chat?rezept=…`)
 * and a typed mention still name them: for resolution only.
 */
export const defaultAgentRecipes: ResolvedSkill[] = SKILLS.filter(
  (skill) =>
    isUserFacingSkill(skill) &&
    skill.identifier === DEFAULT_SYSTEM_AGENT_ID &&
    // Recipes of a restricted product stay unknown here, also to a typed mention.
    !isProductRecipe(skill)
).map((skill) => ({ ...skill, icon: resolveSkillIcon(skill.iconKey) }));

export function getDefaultAgent(): string {
  return DEFAULT_SYSTEM_AGENT_ID;
}

export interface PinnedAgent {
  identifier: string;
  title: string;
  iconKey?: string;
}

/**
 * Locale-aware pinned sidebar agents — mirrors the web sidebar's
 * `getDefaultAgentEntries`. Sourced from the system-agent definitions (not
 * `SKILLS`), since pinned agents like `gruenerator-ricarda-lang` only exist
 * there. Order follows the agent registry.
 */
export function getPinnedAgents(userLocale: string): PinnedAgent[] {
  const hidden = getHiddenAgentIdentifiers();
  return getVisibleSystemAgentsForLocale(userLocale, getMentionInstance())
    .filter((agent) => agent.pinnedToSidebar === true)
    .filter((agent) => isAdminVisibleAgent(agent.identifier, hidden))
    .map((agent) => ({
      identifier: agent.identifier,
      title: agent.title,
      ...(agent.iconKey ? { iconKey: agent.iconKey } : {}),
    }));
}

export function resolveAgentMention(alias: string): string | null {
  return resolveSkillMention(alias);
}
