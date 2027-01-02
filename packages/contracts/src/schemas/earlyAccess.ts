/**
 * „Next“: features that are not open to everybody yet. An instance admin sets a
 * stage per feature and country under `/admin/next`; in the stage `next` people
 * ask for a feature and are unlocked one by one. The ids are the web's tool ids
 * and stored in `early_access_requests.feature` (F0). Stored rows with an
 * unknown id are skipped when reading.
 */
import { z } from 'zod';

export const earlyAccessFeatureSchema = z.enum([
  'studio-ki-schnitt',
  'sites',
  'meetings',
  'kalender',
  'parteitage',
  'terminumfragen',
  'mail-eingang',
]);
export type EarlyAccessFeature = z.infer<typeof earlyAccessFeatureSchema>;

/** What the page, the admin list and the message to the person call it, and where it lives. */
export const EARLY_ACCESS_FEATURES = {
  'studio-ki-schnitt': { title: 'KI-Schnitt', path: '/studio/ki-schnitt' },
  sites: { title: 'Websites', path: '/sites' },
  meetings: { title: 'Meetings', path: '/meetings' },
  kalender: { title: 'Kalender', path: '/meetings/kalender' },
  parteitage: { title: 'Parteitage', path: '/parteitage' },
  terminumfragen: { title: 'Terminumfragen', path: '/meetings/termine' },
  'mail-eingang': { title: 'Mail-Eingang', path: '/mail-eingang' },
} as const satisfies Record<EarlyAccessFeature, { title: string; path: string }>;

/**
 * Who may use a feature in a country. `admins`: nobody else sees it. `next`: it
 * is offered on `/next` and unlocked per person. `all`: open to the country.
 */
export const earlyAccessStageSchema = z.enum(['admins', 'next', 'all']);
export type EarlyAccessStage = z.infer<typeof earlyAccessStageSchema>;

/** The country setting of the account; without one it counts as Germany. */
export const earlyAccessCountrySchema = z.enum(['de-DE', 'de-AT']);
export type EarlyAccessCountry = z.infer<typeof earlyAccessCountrySchema>;

export const earlyAccessStatusSchema = z.enum(['requested', 'granted']);

/** `granted`: the person may use it, for whatever reason. `requested`: they wait for it. */
export const earlyAccessEntrySchema = z.object({
  feature: earlyAccessFeatureSchema,
  status: earlyAccessStatusSchema,
});
export type EarlyAccessEntry = z.infer<typeof earlyAccessEntrySchema>;

export const earlyAccessResponseSchema = z.object({
  entries: z.array(earlyAccessEntrySchema),
  /** What `/next` offers in the person's country. */
  offered: z.array(earlyAccessFeatureSchema),
});
export type EarlyAccessOverview = z.infer<typeof earlyAccessResponseSchema>;

export const earlyAccessUpdateBodySchema = z.object({
  /** The whole selection. Granted features stay, whether listed or not; what is not offered is ignored. */
  features: z.array(earlyAccessFeatureSchema).max(earlyAccessFeatureSchema.options.length),
});

export const earlyAccessAdminEntrySchema = earlyAccessEntrySchema.extend({
  userId: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  country: earlyAccessCountrySchema,
  requestedAt: z.string(),
  grantedAt: z.string().nullable(),
});
export type EarlyAccessAdminEntry = z.infer<typeof earlyAccessAdminEntrySchema>;

export const earlyAccessFeatureStagesSchema = z.object({
  feature: earlyAccessFeatureSchema,
  stages: z.object({ 'de-DE': earlyAccessStageSchema, 'de-AT': earlyAccessStageSchema }),
});
export type EarlyAccessFeatureStages = z.infer<typeof earlyAccessFeatureStagesSchema>;

export const earlyAccessAdminListSchema = z.object({
  entries: z.array(earlyAccessAdminEntrySchema),
  /** Every feature, in the order of the enum. */
  features: z.array(earlyAccessFeatureStagesSchema),
});
export type EarlyAccessAdminList = z.infer<typeof earlyAccessAdminListSchema>;

export const earlyAccessStageBodySchema = z.object({
  country: earlyAccessCountrySchema,
  stage: earlyAccessStageSchema,
});
/** `unlocked`: how many waiting people the stage `all` has just let in. */
export const earlyAccessStageResponseSchema = z.object({ unlocked: z.number().int() });

export const earlyAccessGrantBodySchema = z.object({ granted: z.boolean() });
export const earlyAccessGrantResponseSchema = z.object({ status: earlyAccessStatusSchema });

export const earlyAccessErrorSchema = z.object({ error: z.string() });
