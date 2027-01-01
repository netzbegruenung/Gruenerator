import { z } from 'zod';

export const shaSchema = z.string().regex(/^[0-9a-f]{40}$/);

/** The commits production runs. Web and API are built and deployed separately. */
export const deployedSchema = z.object({ web: shaSchema, api: shaSchema });
export type Deployed = z.infer<typeof deployedSchema>;

export const audienceSchema = z.enum(['all', 'de-DE', 'de-AT']);

/** A feature that is live but closed to ordinary users, with the PRs that built it. */
export const heldFeatureSchema = z.object({
  feature: z.string().min(1),
  /** File and symbol of the gate, e.g. `apps/web/src/config/adminToolsGate.tsx GATED_TOOLS`. */
  gate: z.string().min(1),
  reason: z.string().min(1),
  prs: z
    .array(
      z.object({
        number: z.number().int(),
        summary: z.string().min(1),
        audience: audienceSchema,
      })
    )
    .min(1),
});
export type HeldFeature = z.infer<typeof heldFeatureSchema>;

/** documentation/changelog/state.json */
export const stateSchema = deployedSchema.extend({ held: z.array(heldFeatureSchema) });
export type State = z.infer<typeof stateSchema>;

export const mergedPrSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string(),
  mergeSha: shaSchema,
  files: z.array(z.string()),
});
export type MergedPr = z.infer<typeof mergedPrSchema>;

const numberSchema = z.number().int();
const textSchema = z.string().trim().min(1);

/** What the AI says about one PR after reading the code at the deployed commit. */
export const verdictSchema = z.discriminatedUnion('visibility', [
  z.object({
    visibility: z.literal('visible'),
    number: numberSchema,
    summary: textSchema,
    audience: audienceSchema,
  }),
  z.object({
    visibility: z.literal('held'),
    number: numberSchema,
    summary: textSchema,
    audience: audienceSchema,
    feature: textSchema,
    gate: textSchema,
    reason: textSchema,
  }),
  z.object({ visibility: z.literal('dropped'), number: numberSchema, reason: textSchema }),
]);
export type Verdict = z.infer<typeof verdictSchema>;
export type VisiblePr = Pick<
  Extract<Verdict, { visibility: 'visible' }>,
  'number' | 'summary' | 'audience'
>;

export const leftOutSchema = z.object({ number: numberSchema, reason: textSchema });
export type LeftOut = z.infer<typeof leftOutSchema>;

const pointSchema = z.object({
  text: textSchema.max(220),
  /** Site-relative page of the docs, e.g. `/docs/guides/chat/texte-im-chat-schreiben`. */
  doc: z.string().nullable(),
  audience: audienceSchema,
  prs: z.array(numberSchema).min(1),
});

export const entrySchema = z.object({
  neu: z.array(pointSchema.extend({ title: textSchema.max(60), text: textSchema.max(320) })).max(6),
  verbessert: z.array(pointSchema).max(12),
  leftOut: z.array(leftOutSchema),
});
export type Entry = z.infer<typeof entrySchema>;

/** A finished point that describes a gated feature after all; counted from 1. */
export const gatedPointSchema = z.object({
  point: numberSchema,
  feature: textSchema,
  gate: textSchema,
  reason: textSchema,
});
export type GatedPoint = z.infer<typeof gatedPointSchema>;

/** What `collect` hands to `judge`. */
export const inputSchema = z.object({
  before: deployedSchema,
  now: deployedSchema,
  prs: z.array(mergedPrSchema).min(1),
});
export type Input = z.infer<typeof inputSchema>;

/** What `judge` hands to `write`. */
export const resultSchema = z.object({
  entry: entrySchema,
  held: z.array(heldFeatureSchema),
  dropped: z.array(leftOutSchema),
});
export type Result = z.infer<typeof resultSchema>;
