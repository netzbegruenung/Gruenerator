import { z } from 'zod';

export const shaSchema = z.string().regex(/^[0-9a-f]{40}$/);

/** The commits production runs. Web and API are built and deployed separately. */
export const deployedSchema = z.object({ web: shaSchema, api: shaSchema });
export type Deployed = z.infer<typeof deployedSchema>;

/** A feature that is live but closed to ordinary users, with the PRs that built it. */
export const heldFeatureSchema = z.object({
  feature: z.string().min(1),
  /** File and symbol of the gate, e.g. `apps/web/src/config/adminToolsGate.tsx GATED_TOOLS`. */
  gate: z.string().min(1),
  reason: z.string().min(1),
  prs: z.array(z.object({ number: z.number().int(), summary: z.string().min(1) })).min(1),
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
