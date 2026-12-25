/**
 * Zod schemas for the instance-admin view „Energie je Turn": what one chat turn
 * costs, not what one model call costs. `user_usage_daily.requests` counts model
 * calls; a single chat turn runs several (classifier, planner steps, tools,
 * answer), so the per-call figure on the transparency page hides the number a
 * person actually compares with — energy per question asked.
 *
 * A turn is one message a person typed into a chat (`chat_messages.role =
 * 'user'`). Energy and CO₂ are the central estimate of the transparency page
 * (measured where a provider reports, estimated from tokens elsewhere). Days are
 * UTC days, the day `user_usage_daily` books on.
 *
 * Counts only — no user id, no content. Read by
 * `GET /api/auth/admin/statistics/energie`.
 */
import { z } from 'zod';

import { usageFeatureSchema } from './userUsage.js';

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const adminEnergyQuerySchema = z.object({
  /** Window length in days, ending today. */
  days: z.coerce.number().int().min(1).max(180).optional(),
});
export type AdminEnergyQuery = z.infer<typeof adminEnergyQuerySchema>;

/** One block of figures; every per-turn value divides by `turns`. */
const energyFiguresSchema = z.object({
  /** Model calls (`user_usage_daily.requests`, token rows only). */
  calls: z.number().nonnegative(),
  input_tokens: z.number().nonnegative(),
  /** Of `input_tokens`, served from the provider's prompt cache. */
  cached_input_tokens: z.number().nonnegative(),
  output_tokens: z.number().nonnegative(),
  energy_wh: z.number().nonnegative(),
  emissions_g: z.number().nonnegative(),
});

export const adminEnergyDaySchema = energyFiguresSchema.extend({
  day: isoDay,
  /** Chat messages typed by people on that day. */
  turns: z.number().int().nonnegative(),
});

export const adminEnergyFeatureSchema = energyFiguresSchema.extend({
  feature: usageFeatureSchema,
});

export const adminEnergyModelSchema = energyFiguresSchema.extend({
  provider: z.string(),
  model: z.string(),
});

export const getAdminEnergyResponseSchema = z.object({
  success: z.literal(true),
  from: isoDay,
  to: isoDay,
  generated_at: z.string(),
  /** Chat turns in the window. */
  turns: z.number().int().nonnegative(),
  /** Feature `chat` only — the calls a chat turn causes. */
  chat: energyFiguresSchema,
  /** Everything, including images, transcription and background runs. */
  total: energyFiguresSchema,
  /** Chat figures per day, oldest first. */
  daily: z.array(adminEnergyDaySchema),
  /** Largest energy first. */
  byFeature: z.array(adminEnergyFeatureSchema),
  /** Token lanes only, largest energy first. */
  byModel: z.array(adminEnergyModelSchema),
});
export type GetAdminEnergyResponseDto = z.infer<typeof getAdminEnergyResponseSchema>;
export type AdminEnergyDay = z.infer<typeof adminEnergyDaySchema>;
export type AdminEnergyFeature = z.infer<typeof adminEnergyFeatureSchema>;
export type AdminEnergyModel = z.infer<typeof adminEnergyModelSchema>;
