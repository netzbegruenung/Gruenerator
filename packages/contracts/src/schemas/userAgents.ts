/**
 * Zod schemas for user-created agent CRUD endpoints.
 * Mirrors apps/api/routes/userAgents/userAgentsContractRouter.ts.
 *
 * Source of truth for the /api/user-agents request/response shapes. The
 * response `agent` mirrors the serializable subset of the canonical `Agent`
 * type (`@gruenerator/shared/agents`) that `rowToAgent` emits.
 *
 * NOTE on `enabledTools`: kept a free string array, NOT a z.enum. The closed
 * set lives in `@gruenerator/shared` (USER_SELECTABLE_TOOLS); this package is
 * intentionally dependency-light and cannot import it. The server router
 * validates membership against that catalog at the boundary.
 */
import { z } from 'zod';

// ── Closed sets ──────────────────────────────────────────────────────────────

/**
 * ADDITIV am 29.08.2026 um `cortecs` erweitert, `litellm` bleibt stehen: der
 * Name steht in gespeicherten Agenten-Konfigurationen und in ausgelieferten
 * Mobile-Bundles (F0, siehe CLAUDE.md). Er wird weiter gelesen und in
 * `getModel` auf Cortecs umgebogen — apps/api/services/ai/litellmRetired.ts.
 */
/** Matches `AgentProvider` in @gruenerator/shared/agents. */
export const agentProviderSchema = z.enum([
  'mistral',
  'anthropic',
  'litellm',
  // legacy: Regolo removed 2026-09-30, kept so stored rows still parse
  'regolo',
  'melious',
  'greenpt',
  'cortecs',
  // Additiv seit 19.12.2026 (Hetzner AI Inference).
  'hetzner',
]);

// ── Shared shapes ──────────────────────────────────────────────────────────────

export const agentParamsSchema = z.object({
  max_tokens: z.number().int().min(100).max(8000),
  temperature: z.number().min(0).max(1),
});

export const agentFewShotExampleSchema = z.object({
  input: z.string(),
  output: z.string(),
  reasoning: z.string().optional(),
});

export type AgentFewShotExample = z.infer<typeof agentFewShotExampleSchema>;

/**
 * Slug identifier: lowercase, digits, dashes. Never uuid-shaped: the API
 * accepts an agent's row uuid wherever it accepts an identifier, and reads a
 * uuid-shaped handle as the uuid first.
 */
const identifierSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9-]+$/, 'Nur Kleinbuchstaben, Ziffern und Bindestriche erlaubt')
  .refine(
    (v) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v),
    'Der Bezeichner darf nicht wie eine UUID aussehen.'
  );

// ── Response item ──────────────────────────────────────────────────────────────

/**
 * The serializable Agent shape returned by the user-agents endpoints. Optional
 * fields are present only when set on the row (rowToAgent uses conditional
 * spreads), so `.optional()` — not `.nullable()` — is correct here.
 */
// Array fields are `.readonly()` so the inferred type matches the canonical
// `Agent` (whose arrays are `readonly string[]`) in both directions — the
// server returns a `UserAgentRecord` (an `Agent` with its `id`) and the
// frontend can hand `body.agents` back as `Agent[]`, both without a cast.
//
// `id` is the row's uuid and the agent's stable handle. `identifier` is only
// unique per owner, so two people's agents can share one — anything that keys,
// dedupes or addresses a user agent across owners must use `id`.
/** Who can see and use an agent (re-exported by `userAgentsSharing.ts`). */
export const userAgentShareModeSchema = z.enum(['private', 'groups', 'authenticated']);
export type UserAgentShareMode = z.infer<typeof userAgentShareModeSchema>;

/**
 * Agents laufen aus: die Besitzer*in wandelt einen eigenen Agent in ein Rezept
 * oder ein persönliches Projekt um. Umwandeln kopiert — der Agent bleibt
 * unverändert und merkt sich je Ziel seinen Nachfolger (`migratedTo.recipe`,
 * `migratedTo.project`; Spalten `user_agents.migrated_recipe_id` und
 * `migrated_project_id`). Die Werte sind F0.
 */
export const agentConversionTargetSchema = z.enum(['recipe', 'project']);
export type AgentConversionTarget = z.infer<typeof agentConversionTargetSchema>;

export const userAgentSchema = z.object({
  id: z.string().guid(),
  identifier: z.string(),
  title: z.string(),
  description: z.string(),
  systemRole: z.string(),
  avatar: z.string(),
  iconKey: z.string().optional(),
  /** Set on the owner's own list, so a picker can tell project-shared from private. */
  shareMode: userAgentShareModeSchema.optional(),
  backgroundColor: z.string(),
  tags: z.array(z.string()).readonly(),
  model: z.string(),
  defaultModel: z.string().optional(),
  provider: agentProviderSchema,
  params: agentParamsSchema,
  openingMessage: z.string(),
  openingQuestions: z.array(z.string()).readonly(),
  locale: z.string(),
  author: z.string(),
  defaultNotebookIds: z.array(z.string()).readonly().optional(),
  plugins: z.array(z.string()).readonly().optional(),
  enabledTools: z.array(z.string()).readonly().optional(),
  /** @deprecated 2026-09-18 — replaced by defaultRecipeMention/defaultRecipeId
   * (a single default recipe binding, not a list). Kept readable so agents
   * created before the switch keep rendering; not written by new saves. */
  skillMentions: z.array(z.string()).readonly().optional(),
  fewShotExamples: z.array(agentFewShotExampleSchema).readonly().optional(),
  inlineSourceLinks: z.boolean().optional(),
  /** Mention of the recipe this agent defaults to. `defaultRecipeId` wins when
   * both are set; older clients/rows only ever carry the mention. Optional, not
   * nullable: `rowToAgent` conditionally spreads this field in and never emits
   * it as `null` — same convention as every other optional field above. */
  defaultRecipeMention: z.string().optional(),
  /** Row id of the default recipe — the stable handle across renames. */
  defaultRecipeId: z.string().guid().optional(),
  /** Share-link key: the link is `<name>-<slugSuffix>` (`agentSharePath`).
   * `identifier` is unique only per owner and cannot name one agent. */
  slugSuffix: z.string().optional(),
  /** Set once the owner converted the agent (`POST …/:identifier/convert`).
   * The agent itself stays untouched; this only points at its successor. */
  migratedTo: z
    .object({ recipe: z.string().guid().optional(), project: z.string().guid().optional() })
    .optional(),
});

export type UserAgent = z.infer<typeof userAgentSchema>;

// ── Umwandeln in Rezept oder Projekt ──────────────────────────────────────────

export const agentConversionBodySchema = z.object({
  target: agentConversionTargetSchema,
  /** `true`: nur berechnen, was mitkommt, nichts anlegen (der Dialog). */
  dryRun: z.boolean().optional(),
  /** `true`: auch bei bestehendem Nachfolger desselben Ziels neu anlegen. */
  fresh: z.boolean().optional(),
});
export type AgentConversionBody = z.infer<typeof agentConversionBodySchema>;

/** Welcher Teil eines Agents gemeint ist — der Dialog zeigt je Teil eine Zeile. */
export const agentConversionPartSchema = z.enum([
  'role',
  'examples',
  'notebooks',
  'defaultRecipe',
  'opening',
  'groupShares',
  'public',
  'tools',
  'model',
  'recurringTasks',
]);
export type AgentConversionPart = z.infer<typeof agentConversionPartSchema>;

/**
 * `carried`: kommt mit. `dropped`: fällt weg. `later`: bleibt vorerst am Agent
 * bzw. wirkt im Nachfolger noch nicht — ein Folgeschritt holt es nach.
 */
export const agentConversionOutcomeSchema = z.enum(['carried', 'dropped', 'later']);
export type AgentConversionOutcome = z.infer<typeof agentConversionOutcomeSchema>;

export const agentConversionItemSchema = z.object({
  part: agentConversionPartSchema,
  outcome: agentConversionOutcomeSchema,
  note: z.string(),
});
export type AgentConversionItem = z.infer<typeof agentConversionItemSchema>;

export const agentConversionResultSchema = z.object({
  kind: agentConversionTargetSchema,
  ref: z.string().guid(),
  /** Web-Pfad des Nachfolgers (`/agentura/rezept/…`, `/projekte/…`). */
  path: z.string(),
});

export const agentConversionResponseSchema = z.object({
  success: z.literal(true),
  target: agentConversionTargetSchema,
  items: z.array(agentConversionItemSchema),
  /** Gesetzt, wenn die Umwandlung in dieses Ziel nicht geht — mit dem Grund. */
  blocked: z.string().nullable(),
  /** Der Nachfolger bestand schon und wurde nicht neu angelegt. */
  alreadyConverted: z.boolean(),
  /** Bei `dryRun` der bestehende Nachfolger oder `null`. */
  result: agentConversionResultSchema.nullable(),
});
export type AgentConversionResponse = z.infer<typeof agentConversionResponseSchema>;

/**
 * The lean projection the @-mention picker needs — NOT the full agent.
 *
 * Deliberately without `systemRole`: this list carries agents shared into the
 * caller's groups, and a picker entry needs a label, an icon and the identifier
 * it routes to, not a teammate's prompt. `sharedFromGroup` is the group an
 * agent reached the caller through, `null` for their own.
 */
export const mentionableUserAgentSchema = z.object({
  id: z.string().guid(),
  identifier: z.string(),
  title: z.string(),
  description: z.string(),
  avatar: z.string(),
  iconKey: z.string().optional(),
  backgroundColor: z.string(),
  sharedFromGroup: z.string().nullable(),
});

export type MentionableUserAgent = z.infer<typeof mentionableUserAgentSchema>;

// ── Request bodies ───────────────────────────────────────────────────────────

export const createUserAgentBodySchema = z.object({
  identifier: identifierSchema,
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  systemRole: z.string().min(10),
  avatar: z.string().min(1).max(8),
  iconKey: z.string().max(64).nullish(),
  backgroundColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  tags: z.array(z.string()).default([]),
  model: z.string().default('mistral-large-latest'),
  defaultModel: z.string().nullish(),
  provider: agentProviderSchema.default('mistral'),
  params: agentParamsSchema.default({ max_tokens: 3000, temperature: 0.5 }),
  openingMessage: z.string().default(''),
  openingQuestions: z.array(z.string()).default([]),
  locale: z.string().default('de-DE'),
  author: z.string().default('Eigene*r Agent*in'),
  defaultNotebookIds: z.array(z.string()).nullish(),
  plugins: z.array(z.string()).nullish(),
  enabledTools: z.array(z.string()).nullish(),
  fewShotExamples: z.array(agentFewShotExampleSchema).nullish(),
  inlineSourceLinks: z.boolean().nullish(),
  defaultRecipeMention: z.string().nullish(),
  defaultRecipeId: z.string().guid().nullish(),
});

export type CreateUserAgentBody = z.infer<typeof createUserAgentBodySchema>;

/** Patch: every field optional except `identifier`, which is immutable. */
export const updateUserAgentBodySchema = createUserAgentBodySchema.partial().omit({
  identifier: true,
});

export type UpdateUserAgentBody = z.infer<typeof updateUserAgentBodySchema>;

// ── Response wrappers ──────────────────────────────────────────────────────────

export const userAgentsListResponseSchema = z.object({
  success: z.boolean(),
  agents: z.array(userAgentSchema),
});

export const mentionableUserAgentsListResponseSchema = z.object({
  success: z.boolean(),
  agents: z.array(mentionableUserAgentSchema),
});

export const userAgentItemResponseSchema = z.object({
  success: z.boolean(),
  agent: userAgentSchema,
});

export const userAgentDeleteResponseSchema = z.object({
  success: z.boolean(),
});

/**
 * Error body. `agent` is optional so a conflict response can carry the
 * conflicting agent alongside the message.
 */
export const userAgentErrorResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  agent: userAgentSchema.optional(),
});

// ── Draft (creator) ───────────────────────────────────────────────────────────

/**
 * POST /api/user-agents/draft — synthesize a spec from a one-shot freeform
 * brief (the guided-assistant entry point).
 */
export const MAX_DRAFT_BRIEF_CHARS = 4000;

export const draftAgentBodySchema = z.object({
  description: z.string().min(1).max(MAX_DRAFT_BRIEF_CHARS),
});

/**
 * The agent spec the creator synthesizes from the conversation. A subset of the
 * create body — `identifier`, `model`/`provider`/`params`, and the notebook
 * binding are filled in by the frontend (slug derivation, defaults, the
 * notebook picker), not the LLM.
 */
export const draftedAgentSpecSchema = z.object({
  title: z.string(),
  description: z.string(),
  systemRole: z.string(),
  iconKey: z.string(),
  backgroundColor: z.string(),
  enabledTools: z.array(z.string()),
  /** @deprecated — remove after 2026-12-18. The deployed web bundle still
   * reads this field; new drafts should populate `defaultRecipeMention`
   * instead. */
  skillMentions: z.array(z.string()),
  locale: z.string(),
  openingMessage: z.string(),
  openingQuestions: z.array(z.string()),
  defaultRecipeMention: z.string().nullable(),
});

export type DraftedAgentSpec = z.infer<typeof draftedAgentSpecSchema>;

export const userAgentDraftResponseSchema = z.object({
  success: z.boolean(),
  spec: draftedAgentSpecSchema,
});
