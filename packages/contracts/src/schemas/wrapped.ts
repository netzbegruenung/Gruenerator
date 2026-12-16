/**
 * Grünerator Wrapped — the year in review at `/wrapped`.
 *
 * Mirrors apps/api/routes/wrapped/wrappedContractRouter.ts. The platform story
 * and the Landesverband stories are computed once per edition and frozen in
 * `wrapped_snapshots`; only the personal chapter (`/api/wrapped/me`) is live.
 */
import { z } from 'zod';

import { adminStatsKindSchema } from './adminStats.js';
import { landesverbandIdSchema } from './groups.js';
import { topicCategorySchema } from './monitor.js';
import { usageFeatureSchema, userWorksSchema } from './userUsage.js';

/**
 * The edition on show. `to` is exclusive: 2026-12-01 means "up to and
 * including 30 November", eleven full months. `usageFrom` is the first day
 * with rows in `user_usage_daily` on production (the code shipped on 24.07.,
 * production recorded from 11.08.) — every energy figure covers only
 * `usageFrom..to`, and every slide showing one has to say so. Requests are
 * counted for the whole edition from chat messages and `generation_logs`.
 */
export const WRAPPED_EDITION = {
  id: '2026',
  from: '2026-01-01',
  to: '2026-12-01',
  usageFrom: '2026-08-11',
} as const;

/**
 * What a request was for, over the whole year: the kind of chat thread it was
 * sent in, or the text generator that handled it (`generation_logs`, until
 * June 2026). `other` collects generator types without an entry.
 */
export const wrappedFormatSchema = z.enum([
  'chat',
  'notebook',
  'search',
  'eigener',
  'social',
  'universal',
  'antrag',
  'rede',
  'wahlprogramm',
  'buergeranfragen',
  'text_improver',
  'leichte_sprache',
  'custom_generator',
  'other',
]);
export type WrappedFormat = z.infer<typeof wrappedFormatSchema>;

const formatCountsSchema = z.array(
  z.object({ format: wrappedFormatSchema, count: z.number().int().nonnegative() })
);

/**
 * What the chat did in a turn, from the intent and the tool calls stored with
 * each answer (`chat_messages.tool_results`). A turn counts once per kind.
 */
export const wrappedChatToolSchema = z.enum([
  'sharepic',
  'bild',
  'video',
  'websuche',
  'parteiwissen',
  'parlament',
  'webseite',
  'dokument',
  'praesentation',
  'tabelle',
  'zusammenfassung',
  'rechnen',
]);
export type WrappedChatTool = z.infer<typeof wrappedChatToolSchema>;

/**
 * The kinds that leave something behind — what a person asked the chat to
 * make. The rest (web search, party knowledge, parliaments, reading a page,
 * arithmetic) is mostly the model looking things up on its own initiative.
 * Plain text answers have no kind: whether an answer wrote a text or answered
 * a question cannot be told apart from what is stored.
 */
export const WRAPPED_CREATION_TOOLS = [
  'sharepic',
  'bild',
  'video',
  'dokument',
  'praesentation',
  'tabelle',
  'zusammenfassung',
] as const satisfies readonly WrappedChatTool[];

export const isCreationTool = (tool: WrappedChatTool): boolean =>
  (WRAPPED_CREATION_TOOLS as readonly WrappedChatTool[]).includes(tool);

const chatToolCountsSchema = z
  .array(z.object({ tool: wrappedChatToolSchema, count: z.number().int().nonnegative() }))
  .default([]);

export const wrappedEditionIdSchema = z.enum([WRAPPED_EDITION.id]);

/**
 * A guess question, generated with the numbers it is about. `pick` options are
 * raw values the slide formats (a month key, a topic, a feature, a word);
 * `estimate` options are numbers in the unit the slide names.
 */
export const wrappedQuizSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('pick'),
    options: z.array(z.string()).min(2).max(4),
    answer: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal('estimate'),
    options: z.array(z.number()).min(2).max(4),
    answer: z.number().int().nonnegative(),
  }),
]);
export type WrappedQuiz = z.infer<typeof wrappedQuizSchema>;

const countSchema = z.number().int().nonnegative();

// ── Platform ────────────────────────────────────────────────────────────────

export const wrappedPlatformSchema = z.object({
  edition: wrappedEditionIdSchema,
  computedAt: z.string(),
  /** What was created in the whole edition window; kinds under the group threshold are left out. */
  works: z.array(z.object({ kind: adminStatsKindSchema, count: countSchema })),
  /**
   * Requests over the whole edition: messages people wrote in the chat plus
   * text generations. A lower bound — purged threads and deleted accounts are
   * gone. `null` on an instance with too few people to publish.
   */
  year: z
    .object({
      requests: countSchema,
      activeUsers: countSchema,
      /** One entry per month of the edition, oldest first. */
      monthly: z.array(z.object({ month: z.string(), chat: countSchema, generators: countSchema })),
      /** Most first; formats under the group threshold are left out. */
      formats: formatCountsSchema,
      /** Chat turns per kind, most first; kinds used by fewer people than the group threshold are left out. */
      tools: chatToolCountsSchema,
      /**
       * Fewest requests that still put a person among the most active `top`
       * percent, for "Du gehörst zu den aktivsten 10 %". Only tiers holding at
       * least the group threshold of people.
       */
      tiers: z.array(z.object({ top: z.number().int().positive(), minRequests: countSchema })),
      /**
       * Strom und CO₂ of the whole edition, extrapolated from the usage window
       * by requests (two significant digits). Likely high: the chat made fewer
       * model calls per request in spring than in autumn. `null` without usage.
       */
      footprint: z
        .object({ energyWh: z.number(), emissionsG: z.number() })
        .nullable()
        .default(null),
    })
    .nullable()
    .default(null),
  /** `usageFrom..to` only; `null` when Transparenz had too little data to publish. */
  usage: z
    .object({
      since: z.string(),
      activeUsers: countSchema,
      requests: z.number(),
      images: z.number(),
      transcriptions: z.number(),
      searches: z.number(),
      /** Most requests first. */
      byFeature: z.array(z.object({ feature: usageFeatureSchema, requests: z.number() })),
      energyWh: z.number(),
      emissionsG: z.number(),
      /** 0..1 — share of the energy that was measured rather than estimated. */
      measuredShare: z.number(),
    })
    .nullable(),
  quizzes: z.object({
    feature: wrappedQuizSchema.nullable(),
    energy: wrappedQuizSchema.nullable(),
    /** Options are formats. No longer generated: nearly everything went through the chat. */
    format: wrappedQuizSchema.nullable().default(null),
    /** Options are creation kinds (`WRAPPED_CREATION_TOOLS`). */
    tool: wrappedQuizSchema.nullable().default(null),
  }),
});
export type WrappedPlatform = z.infer<typeof wrappedPlatformSchema>;

// ── Landesverband ───────────────────────────────────────────────────────────

export const wrappedLvSchema = z.object({
  edition: wrappedEditionIdSchema,
  computedAt: z.string(),
  lvId: landesverbandIdSchema,
  name: z.string(),
  totals: z.object({
    /** Every document in the window, year-precision dates included. */
    documents: countSchema,
    /** Documents with a day-precise date — the base of every time figure. */
    dated: countSchema,
    party: countSchema,
    fraktion: countSchema,
  }),
  /** One entry per month of the edition, oldest first. */
  monthly: z.array(z.object({ month: z.string(), count: countSchema })),
  strongestMonth: z.object({ month: z.string(), count: countSchema }).nullable(),
  busiestDay: z.object({ day: z.string(), count: countSchema }).nullable(),
  /** Top five, with the share across all Landesverbände (`null` outside the LV collection). */
  topics: z.array(
    z.object({
      topic: topicCategorySchema,
      count: countSchema,
      share: z.number(),
      baselineShare: z.number().nullable(),
    })
  ),
  /** The topic furthest above the all-LV share; `null` without a baseline or a clear lead. */
  standout: z
    .object({ topic: topicCategorySchema, share: z.number(), baselineShare: z.number() })
    .nullable(),
  /** Words typical of this LV against all others. */
  terms: z.array(z.object({ word: z.string(), count: countSchema, lift: z.number() })),
  persons: z.array(z.object({ person: z.string(), count: countSchema })),
  /**
   * The Landesverband whose topics lean the same way (deviation from the
   * all-LV share, cosine), with the topics both write more about than average.
   * `null` outside the LV collection or without a clear partner.
   */
  match: z
    .object({
      lvId: landesverbandIdSchema,
      name: z.string(),
      similarity: z.number(),
      shared: z.array(topicCategorySchema).min(1),
      /** Up to three content words both use clearly more often than the others. */
      words: z.array(z.string()),
    })
    .nullable(),
  quizzes: z.object({
    month: wrappedQuizSchema.nullable(),
    topic: wrappedQuizSchema.nullable(),
    term: wrappedQuizSchema.nullable(),
    /** Options are Landesverband ids. */
    match: wrappedQuizSchema.nullable(),
  }),
});
export type WrappedLv = z.infer<typeof wrappedLvSchema>;

/** The sections a compute run may blank for one LV (`berlin:persons`). */
export const wrappedOmitSectionSchema = z.enum(['persons', 'terms', 'topics']);
export type WrappedOmitSection = z.infer<typeof wrappedOmitSectionSchema>;

// ── Personal ────────────────────────────────────────────────────────────────

export const wrappedMeSchema = z.object({
  edition: wrappedEditionIdSchema,
  /** For "Mach dich bereit, …"; `null` without a name in the profile. */
  firstName: z.string().nullable(),
  /** Created inside the edition window (Europe/Berlin days). */
  works: userWorksSchema,
  /**
   * The person's requests over the whole edition (chat messages in their own
   * threads plus text generations), Europe/Berlin time. `null` without any.
   */
  year: z
    .object({
      requests: countSchema,
      /** First day the person showed up, account or first generation, whichever is earlier. */
      memberSince: z.string().nullable(),
      activeDays: countSchema,
      strongestMonth: z.object({ month: z.string(), requests: countSchema }).nullable(),
      longestStreak: z.object({ days: countSchema, start: z.string(), end: z.string() }).nullable(),
      /** Requests per hour of the day, index 0 = 0–1 Uhr. */
      hours: z.array(countSchema).length(24),
      /** Requests per weekday, index 0 = Monday. */
      weekdays: z.array(countSchema).length(7),
      /** Most first. */
      formats: formatCountsSchema,
      /** Chat turns per kind, most first. */
      tools: chatToolCountsSchema,
    })
    .nullable()
    .default(null),
  /** `usageFrom..to` (UTC days); `null` without any recorded request. */
  usage: z
    .object({
      since: z.string(),
      requests: z.number(),
      activeDays: countSchema,
      busiestDay: z.object({ day: z.string(), requests: z.number() }).nullable(),
      byFeature: z.array(z.object({ feature: usageFeatureSchema, requests: z.number() })),
      energyWh: z.number(),
      emissionsG: z.number(),
    })
    .nullable(),
  /** Options were formats. No longer generated: nearly everything went through the chat. */
  quiz: wrappedQuizSchema.nullable(),
  /** Options are creation kinds (`WRAPPED_CREATION_TOOLS`). */
  toolQuiz: wrappedQuizSchema.nullable().default(null),
});
export type WrappedMe = z.infer<typeof wrappedMeSchema>;

// ── Endpoints ───────────────────────────────────────────────────────────────

export const wrappedPreviewQuerySchema = z.object({
  /** Instance admins see unpublished drafts; ignored for everyone else. */
  preview: z.enum(['1']).optional(),
});

export const wrappedStoryRefSchema = z.object({
  lvId: landesverbandIdSchema,
  name: z.string(),
});

export const wrappedIndexResponseSchema = z.object({
  edition: wrappedEditionIdSchema,
  from: z.string(),
  to: z.string(),
  usageFrom: z.string(),
  platform: wrappedPlatformSchema.nullable(),
  stories: z.array(wrappedStoryRefSchema),
});
export type WrappedIndexResponse = z.infer<typeof wrappedIndexResponseSchema>;

export const wrappedLvParamsSchema = z.object({ lvId: landesverbandIdSchema });

export const wrappedComputeActionSchema = z.enum(['dry', 'compute', 'publish']);
export type WrappedComputeAction = z.infer<typeof wrappedComputeActionSchema>;

export const wrappedComputeBodySchema = z.object({
  action: wrappedComputeActionSchema,
  /** Only this LV (and no platform story); all when omitted. */
  lv: landesverbandIdSchema.optional(),
  /** `<lvId>:<section>`, blanked before writing. */
  omit: z
    .array(z.string().regex(/^[a-z-]+:(persons|terms|topics)$/, 'expected <lvId>:<section>'))
    .max(50)
    .optional(),
});
export type WrappedComputeBody = z.infer<typeof wrappedComputeBodySchema>;

export const wrappedCoverageRowSchema = z.object({
  /** `platform` or an LV id. */
  ref: z.string(),
  status: z.enum(['ok', 'too_few', 'unavailable', 'written', 'published', 'missing']),
  documents: countSchema,
  dated: countSchema,
  topics: countSchema,
  quizzes: countSchema,
});

export const wrappedComputeResponseSchema = z.object({
  action: wrappedComputeActionSchema,
  edition: wrappedEditionIdSchema,
  rows: z.array(wrappedCoverageRowSchema),
});
export type WrappedComputeResponse = z.infer<typeof wrappedComputeResponseSchema>;

export const wrappedErrorResponseSchema = z.object({ error: z.string() });

// ── Admin page (`/admin/wrapped`) ───────────────────────────────────────────

/** One stored story: `platform` or an LV id, with when it was computed and released. */
export const wrappedAdminSnapshotSchema = z.object({
  ref: z.string(),
  name: z.string(),
  /** ISO time; `null` while the story was never computed. */
  computedAt: z.string().nullable(),
  /** ISO time; `null` while the story is a draft (or missing). */
  publishedAt: z.string().nullable(),
});
export type WrappedAdminSnapshot = z.infer<typeof wrappedAdminSnapshotSchema>;

export const wrappedAdminStatusSchema = z.object({
  edition: wrappedEditionIdSchema,
  from: z.string(),
  to: z.string(),
  /** `WRAPPED_ADMIN_ONLY`: opening Wrapped to everyone is a code change, not a switch. */
  adminOnly: z.boolean(),
  /** The platform story first, then every Landesverband. */
  snapshots: z.array(wrappedAdminSnapshotSchema),
});
export type WrappedAdminStatus = z.infer<typeof wrappedAdminStatusSchema>;
