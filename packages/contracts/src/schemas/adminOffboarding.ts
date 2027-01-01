/**
 * Admin view of the offboarding from the Grünes Netz: connection status,
 * a preview of who is waiting, and the run history.
 * Mirrors apps/api/routes/admin/adminOffboardingContractRouter.ts.
 */
import { z } from 'zod';

export const offboardingRunStatusSchema = z.enum(['running', 'success', 'failed']);
export type OffboardingRunStatus = z.infer<typeof offboardingRunStatusSchema>;

export const offboardingStatusSchema = z.object({
  /** GRUENE_API_USERNAME and GRUENE_API_PASSWORD are set. */
  configured: z.boolean(),
  /** An authenticated call against the Grüne API succeeded. */
  apiReachable: z.boolean(),
  /** Why it is not ready; null when it is. */
  message: z.string().nullable(),
  apiBaseUrl: z.string(),
  serviceName: z.string().nullable(),
});
export type OffboardingStatus = z.infer<typeof offboardingStatusSchema>;

export const offboardingPreviewEntrySchema = z.object({
  grueneNetzId: z.string(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  sherpaId: z.string().nullable(),
  /** The Grünerator account the run would delete; null if none matches. */
  match: z
    .object({
      profileId: z.string(),
      email: z.string().nullable(),
      displayName: z.string().nullable(),
    })
    .nullable(),
  lookupFailed: z.boolean(),
});
export type OffboardingPreviewEntry = z.infer<typeof offboardingPreviewEntrySchema>;

export const offboardingPreviewSchema = z.object({
  total: z.number(),
  found: z.number(),
  notFound: z.number(),
  lookupFailed: z.number(),
  entries: z.array(offboardingPreviewEntrySchema),
});
export type OffboardingPreview = z.infer<typeof offboardingPreviewSchema>;

export const offboardingRunSchema = z.object({
  id: z.string(),
  status: offboardingRunStatusSchema,
  startedBy: z.string().nullable(),
  deleted: z.number(),
  anonymized: z.number(),
  notFound: z.number(),
  failed: z.number(),
  retriesProcessed: z.number(),
  errorMessage: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type OffboardingRun = z.infer<typeof offboardingRunSchema>;

export const offboardingRunsResponseSchema = z.object({
  runs: z.array(offboardingRunSchema),
});

export const adminOffboardingErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
