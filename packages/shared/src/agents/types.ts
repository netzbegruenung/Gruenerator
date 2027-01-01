import {
  type SkillRole as ContractSkillRole,
  type UserAgentShareMode,
} from '@gruenerator/contracts';

import { type LandesverbandContentType } from '../search/collections/landesverbandSources.js';

import type { ComponentType } from 'react';

// 'regolo' is legacy: Regolo removed 2026-09-30, kept so stored rows still parse
export type AgentProvider =
  'mistral' | 'anthropic' | 'litellm' | 'regolo' | 'melious' | 'greenpt' | 'cortecs' | 'hetzner';

export type SkillIcon = ComponentType<{ className?: string }>;

export interface AgentParams {
  max_tokens: number;
  temperature: number;
}

export interface FewShotExample {
  input: string;
  output: string;
  reasoning?: string;
}

export interface ToolRestrictions {
  /**
   * Single canonical definition shared by `apps/api` (under
   * `exactOptionalPropertyTypes: true`) and the web/shared callers. Each field
   * is explicitly `T | undefined` so spread assignments from objects whose
   * properties may be `undefined` type-check on both sides.
   */
  allowedCollections?: readonly string[] | undefined;
  defaultCollection?: string | undefined;
  examplesCountry?: 'DE' | 'AT' | undefined;
  personSearchEnabled?: boolean | undefined;
  /**
   * Per-Landesverband scope for press/social examples. Accepts a single short
   * code (e.g. 'BE') or an array (e.g. ['BE', 'BE-F']) when the LV publishes
   * under multiple codes (Berlin & Thüringen carry both Landesverband and
   * Fraktion). Press filters via Qdrant `landesverband` field; social
   * currently logs only (Apify follow-up will add the field to social_media_examples).
   */
  examplesLvScope?: string | readonly string[] | undefined;
  /**
   * When set, `search_examples` queries this Qdrant collection name instead
   * of the default `social_media_examples`. Used by per-person tweet-style
   * agents (e.g. "Tweet wie Ricarda" → `ricarda_lang_tweets`) so the few-shot
   * grounding comes from that person's tweets only.
   */
  examplesCollection?: string | undefined;
}

/**
 * Hard-pinned filters merged into tool calls (Qdrant filter / examples service).
 * Invisible to the LLM — applied server-side in directSearchExecutors.
 * Used for LV-scoped agents so e.g. the Berlin agent always cites Berlin sources
 * regardless of what (if anything) the model passes as filter arguments.
 */
export interface AgentDefaultFilter {
  /** Landesverband shortName(s), e.g. 'BE' or ['BE', 'BE-F']. */
  landesverband?: readonly string[] | string;
  /**
   * Content types an LV agent searches exclusively (e.g. `['beschluss']`).
   * Pinned onto every search of the Landesverband collection — it overrides
   * the model's own `content_type` argument, and it leaves other collections
   * alone (their payload has no such field).
   */
  content_type?: readonly LandesverbandContentType[];
}

/**
 * Which user-locale audience an agent is meant for.
 * - `'de-DE'` — only German users see it (Landesverband PR agents, German-only
 *   persona agents, anything tied to Bundestag / German LV substrates).
 * - `'de-AT'` — only Austrian users see it (none yet at the time of writing).
 * - `'all'` — visible to everyone; the agent itself adapts to `userLocale`
 *   (e.g. system prompt forks via `LÄNDERKONTEXT: ÖSTERREICH` for AT users).
 * - `undefined` — treated as `'all'` for backward compatibility.
 */
export type AgentAudience = 'de-DE' | 'de-AT' | 'all';

/**
 * Per-locale UI override bundle. Fields here win over the agent's top-level
 * defaults when a matching user locale resolves the agent. Used for agents
 * marked `audience: 'all'` that want to swap welcome copy, opening questions,
 * or description text per locale without forking into two registry entries.
 */
export interface AgentLocalization {
  title?: string;
  description?: string;
  openingMessage?: string;
  welcomeQuestion?: string;
  openingQuestions?: readonly string[];
}

export interface Agent {
  /**
   * Row uuid of a user-created agent — its stable handle. Omitted on registry
   * agents, whose `identifier` is globally unique. A user agent's `identifier`
   * is unique only per owner, so key and dedupe through `agentKey`.
   */
  id?: string;
  identifier: string;
  /** Share-link key of a user agent (`<name>-<slugSuffix>`, see
   * `agentSharePath`). Absent on registry agents and on rows from before
   * the column existed. */
  slugSuffix?: string;
  /** Nur Nutzer-Agents: Nachfolger nach dem Umwandeln (Row-Ids von Rezept bzw.
   * Projekt). Der Agent selbst bleibt dabei unverändert. */
  migratedTo?: { recipe?: string; project?: string };
  /**
   * Optional URL slug override. When set, `/agents/<slug>` resolves here and
   * link-builders emit this instead of the `gruenerator-`-stripped identifier.
   * The derived slug stays a working alias, so old links never break. Used for
   * agents whose derived slug is unwieldy (`oeffentlichkeitsarbeit-mecklenburg-vorpommern`).
   */
  slug?: string;
  title: string;
  description: string;
  systemRole: string;
  avatar: string;
  backgroundColor: string;
  tags: readonly string[];
  model: string;
  defaultModel?: string;
  provider: AgentProvider;
  params: AgentParams;
  openingMessage: string;
  /**
   * Friendly question rendered as the WelcomeScreen heading before the user
   * sends their first message. May contain the `{firstName}` token to
   * personalize. When omitted, the screen falls back to a generic
   * "Hallo {firstName}, wie kann ich helfen?" greeting.
   */
  welcomeQuestion?: string;
  openingQuestions: readonly string[];
  locale: string;
  author: string;
  plugins?: readonly string[];
  toolRestrictions?: ToolRestrictions;
  enabledTools?: readonly string[];
  fewShotExamples?: readonly FewShotExample[];
  routeTo?: 'chat' | 'search';
  defaultFilter?: AgentDefaultFilter;
  /**
   * Hide this agent from agent-picker / inventory UIs. The identifier stays
   * live in the registry (so backend fallbacks and existing chat threads
   * keep resolving), but no UI surface offers it to the user. Used for
   * legacy or technical-fallback agents we don't want users to discover.
   */
  hiddenFromInventory?: boolean;
  /**
   * Restrict this agent to web. When true it is hidden from the mobile agent
   * picker / notebook lists, and a mobile deep-link to it falls back to the
   * default agent. Web is unaffected. The identifier stays live in the registry
   * so the backend keeps resolving it (legacy threads, direct links). Used for
   * features whose UI can't run on React Native — e.g. the canvas-editor-backed
   * sharepic flow, which has no Hermes-compatible renderer. See
   * `isAgentVisibleForPlatform`.
   */
  webOnly?: boolean;
  /**
   * Notebooks this agent binds as its combined default knowledge base. All of
   * them scope the agent's search server-side (resolved from the agent record
   * in ChatGraph), and the chat composer auto-selects the first for continuity.
   * Used by the per-LV PR agents so the regional notebook pairs with the
   * regional agent without an extra click. Set by the LV-spec generators;
   * absent on hand-written entries.
   */
  defaultNotebookIds?: readonly string[];
  /**
   * Routing hint for the "Automatisch" model picker. Read by the frontend
   * resolver (`resolveAutoModel`) to map this agent to a context-appropriate
   * model without hand-curating ID lists. `'creative'` → Gemma 4 today;
   * `'precise'` → Mistral (strong instruction-following, e.g. the agent
   * creator); `'research'` is reserved for a future bucket.
   */
  autoRoutingHint?: 'creative' | 'precise' | 'research';
  /** Fire the example search on every content-creation turn. See the frontmatter schema. */
  alwaysSearchesExamples?: boolean;
  /**
   * @deprecated 2026-09-18 — see defaultRecipeMention. Kept readable so agents
   * created before the switch keep rendering; not written by new saves.
   *
   * System skill `mention` strings (e.g. `'presse'`, `'antrag'`) surfaced as
   * clickable quick-starts on this agent's chat landing. Each resolves via
   * `resolveSkillMention` to the skill's `promptTemplate`, which is inserted
   * into the composer on click. Set by the agent creator / builder; absent on
   * hand-written system entries (which use `openingQuestions` instead).
   */
  skillMentions?: readonly string[];
  /**
   * Platform-neutral icon concept, kebab-case. For system agents the closed set
   * is `AGENT_ICON_KEYS` (./agentIcons.js); the codegen validates every *.md
   * against it (`build-agents.ts::detectUnknownIconKeys`), and the three
   * platform registries map it to their icon system:
   * `packages/chat/src/lib/agentIcons.ts`,
   * `apps/web/…/Sidebar/sidebarAgentConfig.ts` (both react-icons/pi) and
   * `apps/mobile/components/chat/sidebarIcons.ts` (Ionicons).
   *
   * Stays `string` here because user-created agents share this type and carry a
   * Phosphor component name instead (`PiSparkle`, see `SUGGESTED_AGENT_ICONS`).
   *
   * Per-LV `gruenerator-oeffentlichkeitsarbeit-*` agents inherit the megaphone
   * via prefix special-case, so they need no `iconKey` of their own.
   */
  iconKey?: string;
  /**
   * Who can see a user-created agent — only on the owner's own list
   * (`GET /api/user-agents`); registry agents and other lists leave it out.
   */
  shareMode?: UserAgentShareMode;
  /**
   * Surfaces this agent as a pinned entry in the web sidebar (always visible,
   * separate from user favorites). Label and icon come from the agent's
   * `title` and `iconKey` respectively — set both before flipping this on.
   * Used to derive `DEFAULT_AGENT_ENTRIES` and `PINNED_AGENT_IDS` so adding a
   * new pinned agent is a single edit in the agent definition.
   */
  pinnedToSidebar?: boolean;
  /**
   * UI grouping bucket on AgentListPage. Currently only `'gruppen'` is defined
   * (the synthetic "shared with my groups" bucket, never assigned in config).
   * Additional categories will be added as the agent taxonomy stabilizes.
   */
  category?: AgentCategory;
  /**
   * Which user-locale audience this agent is meant for. Governs sidebar /
   * inventory visibility — backend can still resolve the agent by identifier
   * regardless (for direct URL access or legacy thread reconstruction).
   * See `AgentAudience` for the semantics; undefined ≈ `'all'`.
   */
  audience?: AgentAudience;
  /**
   * Optional per-locale overrides applied by `localizeAgent(agent, locale)`.
   * Useful for `audience: 'all'` agents that should swap title / opening
   * copy per user locale without forking into two registry entries.
   */
  localized?: Partial<Record<'de-DE' | 'de-AT', AgentLocalization>>;
  /**
   * When true, the source URLs of search hits are injected into the model's
   * text context, so the agent can write concrete article links inline into
   * its answer (e.g. ready-to-send emails/letters whose copied text doesn't
   * carry the chat UI's clickable `[N]` source cards). Default off — normal
   * chat relies on the `[N]` cards instead. Read by the ChatGraph respond node.
   */
  inlineSourceLinks?: boolean;
  /**
   * Recipe (`Skill.mention`) the single-pass respond path loads when the user
   * picked none — the agent's core text form (e.g. `presse-berlin` for the
   * Berlin PR agent). Keeps the agent's systemRole down to identity while the
   * craft rules live in exactly one place, the recipe body. The agentic loop
   * lets the model pick via `rezept_laden` — except on a Landesverband agent
   * that owns exactly this one recipe (Bürger*innenanfragen): there it is
   * loaded up front (`ownedDefaultRecipeMention`). An explicit composer
   * mention always wins.
   */
  defaultRecipeMention?: string;
  /**
   * Row id of the default recipe (a user recipe, own/shared/public) — the
   * stable handle across renames. Wins over `defaultRecipeMention` when both
   * are set. See `EffectiveRecipeChoice`/`resolveEffectiveRecipeMention`.
   */
  defaultRecipeId?: string;
}

export type AgentCategory = 'gruppen';

export const AGENT_CATEGORY_LABELS: Record<AgentCategory, string> = {
  gruppen: 'Geteilt mit Projekten',
};

export type SkillCategory = 'presse' | 'social' | 'dokumente' | 'recherche' | 'sonstiges';

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  presse: 'Presse & Kommunikation',
  social: 'Social Media',
  dokumente: 'Dokumente & Texte',
  recherche: 'Recherche & Analyse',
  sonstiges: 'Sonstiges',
};

/**
 * Die Ebene eines Landesverbands, für die ein Rezept geschrieben ist. Partei
 * meint den Landesverband, Fraktion die Landtagsfraktion — im Korpus getrennt
 * durch das `-F`-Suffix am LV-Code (`HE` ↔ `HE-F`).
 */
export type LvEbene = 'partei' | 'fraktion';

/** Siehe `Skill.rolle`. */
export type SkillRole = ContractSkillRole;

export interface Skill {
  identifier: string;
  title: string;
  description: string;
  iconKey: string;
  icon?: SkillIcon;
  avatar: string;
  backgroundColor: string;
  mention: string;
  skillCategory?: SkillCategory;
  promptTemplate?: string;
  isSystemDefault?: boolean;
  /** Locale visibility, same semantics as `AgentAudience` on agents. Undefined ≈ `'all'`. */
  audience?: AgentAudience;
  /**
   * Für welche Ebene eines Landesverbands dieses Rezept schreibt. Schneidet die
   * PM-Beispielsuche zu — ohne die Angabe erdet sich ein Partei-Rezept
   * überwiegend in Fraktions-PMs. Siehe `skillFrontmatterSchema`.
   */
  lvEbene?: LvEbene;
  /**
   * `textsorte` (Vorgabe) gibt die Form vor und ist exklusiv; `methode` regelt
   * Recherche und Belege und stapelt sich daneben. Siehe `skillFrontmatterSchema`.
   */
  rolle?: SkillRole;
  /** Nur das Modell lädt es; in keiner Nutzerliste. Siehe `skillFrontmatterSchema`, `isUserFacingSkill`. */
  modelOnly?: boolean;
  /**
   * Die Instanzen, auf denen dieses Rezept angeboten wird. Fehlt = überall.
   * Ausgewertet von `agents/skillInstances.ts`; `build-skills.ts` prüft die
   * Werte gegen die Instanz-Registry. Siehe `skillFrontmatterSchema`.
   */
  instances?: readonly string[];
  /** Loop-Werkzeuge, die dieses Rezept empfiehlt. Siehe `skillFrontmatterSchema`. */
  recommendedTools?: readonly string[];
  /** Lane class under "Automatisch", like the agent field. See `skillFrontmatterSchema`. */
  autoRoutingHint?: Agent['autoRoutingHint'];
  // NOTE: there is deliberately no `skillSystemPrompt` here. A skill's prompt
  // body is party-internal and lives outside this repo; the API loads it at
  // runtime (apps/api/services/skills/internalPrompts.ts) and serves it to
  // authenticated clients. This type is bundled into web and mobile, so a field
  // here would publish every prompt — .gitignore cannot help once codegen has
  // read it. Keep the shape metadata-only.
}

/**
 * What the app shell reads from an agent while booting (sidebar, role shortcuts,
 * composer routing). The generated `definitions/slim.generated.ts` carries only
 * these fields, so the boot path does not pull the full catalogue — with its
 * opening copy, few-shot examples and tool config — into the entry chunk.
 * Anything that needs another field reads `SYSTEM_AGENTS` (system.ts).
 */
export type AgentSlim = Pick<
  Agent,
  | 'identifier'
  | 'slug'
  | 'title'
  | 'iconKey'
  | 'routeTo'
  | 'pinnedToSidebar'
  | 'hiddenFromInventory'
  | 'webOnly'
  | 'audience'
> & {
  localized?: Partial<Record<'de-DE' | 'de-AT', Pick<AgentLocalization, 'title'>>>;
};

/** The boot-time view of a system recipe; see {@link AgentSlim}. */
export type SkillSlim = Pick<
  Skill,
  | 'identifier'
  | 'mention'
  | 'title'
  | 'iconKey'
  | 'skillCategory'
  | 'audience'
  | 'modelOnly'
  | 'instances'
>;
