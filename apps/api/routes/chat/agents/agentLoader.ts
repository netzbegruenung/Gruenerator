/**
 * Agent Configuration Loader
 *
 * System agents come from the @gruenerator/shared/agents registry (typed TS, single
 * source of truth shared with the web frontend). Custom user prompts fall back through
 * `getAgentOrCustomPrompt`.
 */

import {
  SYSTEM_AGENTS,
  DEFAULT_SYSTEM_AGENT_ID,
  agentForProduct,
  getSystemAgent,
  type Agent,
} from '@gruenerator/shared/agents';
import { isAllowed } from '@gruenerator/shared/products';

import { env } from '../../../config/env.js';
import { CURRENT_PRODUCT } from '../../../config/product.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { getInternalAgentPrompt } from '../../../services/skills/internalPrompts.js';
import { isUserAgentId } from '../../../services/userAgents/userAgentHandle.js';
import {
  getAccessibleUserAgentById,
  getGroupSharedUserAgent,
  getPublicUserAgent,
  getUserAgent as getUserAgentRow,
} from '../../../services/userAgents/userAgentsRepository.js';
import { createLogger } from '../../../utils/logger.js';

import { getPipelineSystemRole } from './pipelines/index.js';

import type { AgentConfig } from './types.js';

const log = createLogger('AgentLoader');

const missingRoleLogged = new Set<string>();

/**
 * Fills in the party-internal `systemRole`, which the shared registry ships
 * empty on purpose — it is bundled into web and mobile, so a persona there
 * would be public. This is the single seam where a system agent becomes an
 * `AgentConfig`, so every downstream reader sees a complete agent.
 *
 * Drei Fälle:
 *   - Ein Pipeline-Agent (`agents/pipelines/`) bringt seine Persona im Repo mit,
 *     wenn sie reines Handwerk ist. Sie steht in `apps/api` und damit weder im
 *     Web- noch im Mobile-Bundle — das ist der Unterschied, auf den es ankommt,
 *     nicht „öffentlich vs. privat". Ein solcher Agent kann den Rollout gar
 *     nicht verfehlen; am 13.08.2026 lief Einfache Sprache zwei Stunden mit der
 *     generischen Ersatzrolle, weil Salt noch nicht durch war.
 *   - Every agent with an empty systemRole — markdown-defined agents AND the
 *     generated LV agents (lvPrAgents/lvBuergerAgents/lvWahlpruefsteinAgents) —
 *     gets it from `<INTERN_CONTENT_DIR>/agents/<identifier>.md`.
 *   - Nothing on disk means the rollout did not land. Unlike a recipe, an agent
 *     has nothing to fall back *to*, and an empty role makes
 *     `promptAssemblyGraph.buildSystemText` throw — so substitute a generic
 *     role and log once per agent. A blander answer beats a 500, but this is a
 *     misconfiguration and the log has to say so.
 */
/**
 * The persona of a system agent: its own `systemRole`, else the pipeline's,
 * else the one from the intern repo. Null when none was rolled out. Shared with
 * the MCP agent prompts (`routes/mcp-server/agentPrompts.ts`), which otherwise
 * ship the empty registry value (#6004).
 */
export function resolveSystemRole(identifier: string, own: string): string | null {
  return own || getPipelineSystemRole(identifier) || getInternalAgentPrompt(identifier);
}

function withInternalRole(agent: Agent): AgentConfig {
  if (agent.systemRole) return agent as AgentConfig;

  const resolved = resolveSystemRole(agent.identifier, agent.systemRole);
  if (resolved) return { ...agent, systemRole: resolved } as AgentConfig;

  // Suche-Agenten laufen über den SearchGraph, der ihre Persona nie liest —
  // der Ersatz ist dort kein Rollout-Loch.
  if (agent.routeTo !== 'search' && !missingRoleLogged.has(agent.identifier)) {
    missingRoleLogged.add(agent.identifier);
    log.error(
      `No internal systemRole for "${agent.identifier}" — falling back to a generic ` +
        `persona. Check INTERN_CONTENT_DIR and the Salt rollout.`
    );
  }
  return {
    ...agent,
    systemRole:
      env.PRODUCT === 'greendesk'
        ? `Du bist ${agent.title}, ein Assistent für Vereine, Verbände und gemeinnützige Organisationen.`
        : `Du bist ${agent.title}, ein Assistent für BÜNDNIS 90/DIE GRÜNEN.`,
  } as AgentConfig;
}

const isProductAgent = (identifier: string): boolean =>
  isAllowed(CURRENT_PRODUCT.agentIds, identifier);

const toConfig = (agent: Agent): AgentConfig =>
  withInternalRole(agentForProduct(agent, env.PRODUCT));

const sortedAgents: AgentConfig[] = [...SYSTEM_AGENTS]
  .filter((agent) => isProductAgent(agent.identifier))
  .map((agent) => toConfig(agent as Agent))
  .sort((a, b) => {
    if (a.identifier === DEFAULT_SYSTEM_AGENT_ID) return -1;
    if (b.identifier === DEFAULT_SYSTEM_AGENT_ID) return 1;
    return a.title.localeCompare(b.title, 'de');
  });

export async function loadAgents(): Promise<AgentConfig[]> {
  return sortedAgents;
}

export async function getAgent(identifier: string): Promise<AgentConfig | undefined> {
  const agent = isProductAgent(identifier) ? getSystemAgent(identifier) : undefined;
  return agent ? toConfig(agent as Agent) : undefined;
}

export function getDefaultAgentId(): string {
  return DEFAULT_SYSTEM_AGENT_ID;
}

export function clearAgentsCache(): void {
  // No-op: registry is now a static import. Kept for backward-compatible call sites.
}

/**
 * Resolves an agent for a user: system registry → user-created agents
 * (`user_agents` table, owner-scoped) → agents shared into a group the user is
 * an active member of → agents their owner opened to every signed-in user
 * (`share_mode='authenticated'`). Returns undefined if none match; legacy
 * `custom_prompts` fallback lives in `getAgentOrCustomPrompt` below.
 *
 * Converted custom generators are plain `user_agents` rows (identifier
 * `cg-<slug>`), so they resolve through the same path as any other user agent.
 *
 * A user agent's row uuid names exactly one row: it is checked with all three
 * access rules at once, and a miss is final. The identifier rungs serve
 * handles sent before clients knew the uuid — an identifier is unique only per
 * owner, so the group and public rungs pick the oldest match.
 */
export async function getAgentForUser(
  identifier: string,
  userId: string
): Promise<AgentConfig | undefined> {
  const builtIn = await getAgent(identifier);
  if (builtIn) return builtIn;

  try {
    if (isUserAgentId(identifier)) {
      const byId = await getAccessibleUserAgentById(identifier, userId);
      return byId ? ({ ...byId, isUserAgent: true } as AgentConfig) : undefined;
    }

    const userAgent = await getUserAgentRow(userId, identifier);
    if (userAgent) return { ...userAgent, isUserAgent: true } as AgentConfig;

    // Not the owner — fall back to an agent shared into one of the user's
    // groups (dedicated agent-share flow, keyed by the agent's UUID).
    const sharedAgent = await getGroupSharedUserAgent(identifier, userId);
    if (sharedAgent) return { ...sharedAgent, isUserAgent: true } as AgentConfig;

    // Neither owner nor group member. The agent may still be one its owner
    // opened to every signed-in user — that is what the Agentura community
    // shelf offers, and without this branch the card was clickable but the
    // chat route could not load the config behind it (#3469).
    const publicAgent = await getPublicUserAgent(identifier);
    if (publicAgent) return { ...publicAgent, isUserAgent: true } as AgentConfig;
  } catch (error) {
    log.error('[AgentLoader] Error looking up user agent:', error);
  }
  return undefined;
}

/**
 * Resolves an agent by identifier, falling back to user's custom prompts if not found
 * in the built-in registry or user-agents table. This allows custom prompts to be
 * used as agents in the chat via @mention.
 */
export async function getAgentOrCustomPrompt(
  identifier: string,
  userId: string
): Promise<AgentConfig | undefined> {
  const merged = await getAgentForUser(identifier, userId);
  if (merged) return merged;

  try {
    const postgres = getPostgresInstance();
    const results = await postgres.query(
      `SELECT cp.id, cp.name, cp.prompt, cp.slug
       FROM custom_prompts cp
       LEFT JOIN saved_prompts sp ON sp.prompt_id = cp.id AND sp.user_id = $2
       WHERE cp.id::text = $1 AND cp.is_active = true AND cp.deleted_at IS NULL
         AND (cp.user_id = $2 OR cp.is_public = true OR sp.id IS NOT NULL)
       LIMIT 1`,
      [identifier, userId],
      { table: 'custom_prompts' }
    );

    if (!results || results.length === 0) return undefined;

    const customPrompt = results[0] as { id: string; name: string; prompt: string; slug: string };
    const defaultAgent = await getAgent(DEFAULT_SYSTEM_AGENT_ID);
    if (!defaultAgent) return undefined;

    log.info(
      `[AgentLoader] Resolved custom prompt "${customPrompt.name}" (${customPrompt.id}) as agent`
    );

    return {
      ...defaultAgent,
      identifier: customPrompt.id,
      title: customPrompt.name,
      systemRole: customPrompt.prompt,
    };
  } catch (error) {
    log.error('[AgentLoader] Error looking up custom prompt:', error);
    return undefined;
  }
}
