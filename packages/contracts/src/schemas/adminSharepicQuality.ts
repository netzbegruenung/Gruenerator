/**
 * Sharepics zur Qualitätskontrolle: Chat-Sharepics, die Personen nach
 * Einwilligung zur Prüfung freigegeben haben. Die Admin-Ansicht zeigt nur die
 * Spec, nie wer sie erstellt hat.
 * Spiegelt apps/api/routes/admin/adminSharepicQualityContractRouter.ts.
 */
import { z } from 'zod';

import { sharepicVariantSchema } from './chatStreamEvents.js';

export const sharepicQualityListQuerySchema = z.object({
  /** Opaque keyset cursor from the previous page. */
  cursor: z.string().min(1).max(200).optional(),
});
export type SharepicQualityListQuery = z.infer<typeof sharepicQualityListQuerySchema>;

/** One stored sharepic. Never carries the person who made it. */
export const sharepicQualitySampleSchema = z.object({
  canvasId: z.string().uuid(),
  createdAt: z.string(),
  variant: sharepicVariantSchema,
});
export type SharepicQualitySample = z.infer<typeof sharepicQualitySampleSchema>;

export const sharepicQualityListResponseSchema = z.object({
  items: z.array(sharepicQualitySampleSchema),
  nextCursor: z.string().nullable(),
});
export type SharepicQualityListResponse = z.infer<typeof sharepicQualityListResponseSchema>;

export const sharepicQualityErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
