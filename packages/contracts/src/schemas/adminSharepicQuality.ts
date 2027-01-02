/**
 * Friends-Community: Chat-Sharepics und kopierte Social-Posts, die Personen nach
 * Einwilligung geteilt haben. Die Admin-Ansicht zeigt nur den Inhalt, nie von
 * wem er stammt.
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

/** One shared social post. Never carries the person who copied it. */
export const communityPostSchema = z.object({
  messageId: z.string().uuid(),
  createdAt: z.string(),
  content: z.string(),
  /** Title of the recipe the post was written with. */
  recipe: z.string(),
});
export type CommunityPost = z.infer<typeof communityPostSchema>;

export const communityPostListResponseSchema = z.object({
  items: z.array(communityPostSchema),
  nextCursor: z.string().nullable(),
});
export type CommunityPostListResponse = z.infer<typeof communityPostListResponseSchema>;

export const sharepicQualityErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
