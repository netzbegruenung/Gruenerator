/**
 * „Next“: features people ask to test before everybody else, unlocked one by
 * one by an instance admin. The ids are the web's tool ids and stored in
 * `early_access_requests.feature` (F0). When a feature opens for all, take its
 * id out here; stored rows with an unknown id are skipped when reading.
 */
import { z } from 'zod';

export const earlyAccessFeatureSchema = z.enum([
  'studio-ki-schnitt',
  'sites',
  'meetings',
  'kalender',
]);
export type EarlyAccessFeature = z.infer<typeof earlyAccessFeatureSchema>;

/** What the page, the admin list and the message to the person call it, and where it lives. */
export const EARLY_ACCESS_FEATURES = {
  'studio-ki-schnitt': { title: 'KI-Schnitt', path: '/studio/ki-schnitt' },
  sites: { title: 'Websites', path: '/sites' },
  meetings: { title: 'Meetings', path: '/meetings' },
  kalender: { title: 'Kalender', path: '/meetings/kalender' },
} as const satisfies Record<EarlyAccessFeature, { title: string; path: string }>;

export const earlyAccessStatusSchema = z.enum(['requested', 'granted']);

export const earlyAccessEntrySchema = z.object({
  feature: earlyAccessFeatureSchema,
  status: earlyAccessStatusSchema,
});
export type EarlyAccessEntry = z.infer<typeof earlyAccessEntrySchema>;

export const earlyAccessResponseSchema = z.object({ entries: z.array(earlyAccessEntrySchema) });

export const earlyAccessUpdateBodySchema = z.object({
  /** The whole selection. Granted features stay, whether listed or not. */
  features: z.array(earlyAccessFeatureSchema).max(earlyAccessFeatureSchema.options.length),
});

export const earlyAccessAdminEntrySchema = earlyAccessEntrySchema.extend({
  userId: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  requestedAt: z.string(),
  grantedAt: z.string().nullable(),
});
export type EarlyAccessAdminEntry = z.infer<typeof earlyAccessAdminEntrySchema>;

export const earlyAccessAdminListSchema = z.object({
  entries: z.array(earlyAccessAdminEntrySchema),
});

export const earlyAccessGrantBodySchema = z.object({ granted: z.boolean() });
export const earlyAccessGrantResponseSchema = z.object({ status: earlyAccessStatusSchema });

export const earlyAccessErrorSchema = z.object({ error: z.string() });
