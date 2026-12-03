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
 * including 30 November", eleven full months. `usageFrom` is the day
 * `user_usage_daily` started recording — every usage figure covers only
 * `usageFrom..to`, and every slide showing one has to say so.
 */
export const WRAPPED_EDITION = {
  id: '2026',
  from: '2026-01-01',
  to: '2026-12-01',
  usageFrom: '2026-07-24',
} as const;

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
  quiz: wrappedQuizSchema.nullable(),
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
