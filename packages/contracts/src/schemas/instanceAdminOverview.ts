/**
 * Zod schemas for the BGST-instance admin overview — read-only, scoped to
 * whichever single deployment it's mounted on (each deployment has its own
 * Postgres, so this never crosses instances). Data-minimal: no chat content,
 * no `beta_features`/`user_defaults` dump beyond the `roles` projection.
 */
import { z } from 'zod';

export const instanceAdminUserSummarySchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  isAdmin: z.boolean(),
  lastLogin: z.string().nullable(),
  createdAt: z.string().nullable(),
  /** The admin's decision on the „Panda" lane; null = instance default. */
  pandaEnabled: z.boolean().nullable(),
  /** What applies right now: the decision, else the instance default. */
  pandaEffective: z.boolean(),
  /** Whether an admin has unlocked Sites for this account. */
  sitesUnlocked: z.boolean(),
});

export type InstanceAdminUserSummary = z.infer<typeof instanceAdminUserSummarySchema>;

/** Unlock or lock the „Panda" lane for one account (after training). */
export const instanceAdminSetPandaBodySchema = z.object({
  enabled: z.boolean(),
});

/** Unlock or lock Sites for one account. */
export const instanceAdminSetSitesBodySchema = z.object({
  enabled: z.boolean(),
});

export const instanceAdminUserResponseSchema = z.object({
  success: z.boolean(),
  data: instanceAdminUserSummarySchema,
});

/** Grant or revoke instance-admin rights (`profiles.is_admin`) for one account. */
export const instanceAdminSetAdminBodySchema = z.object({
  isAdmin: z.boolean(),
});

/** Optional free-text filter over email and display name (substring, case-insensitive). */
export const instanceAdminUsersQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
});

export const instanceAdminUsersResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(instanceAdminUserSummarySchema),
});

// Read projection over `profiles.user_defaults.profile.roles` — no new
// table, no write capability. Shape mirrors UserRole in @gruenerator/chat
// loosely (kept untyped here since the jsonb blob isn't schema-validated).
export const instanceAdminUserRoleSummarySchema = z.object({
  userId: z.string(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  roles: z.array(z.record(z.string(), z.unknown())).nullable(),
});

export const instanceAdminRolesResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(instanceAdminUserRoleSummarySchema),
});

export const appBundlePlatformSchema = z.enum(['ios', 'android']);

/**
 * One app bundle as the mobile app names it in its request headers, with the
 * number of distinct accounts that used it. Counted per UTC day in redis
 * (HyperLogLog, so only an estimate and no account ids are stored).
 */
export const instanceAdminAppBundleSchema = z.object({
  platform: appBundlePlatformSchema,
  appVersion: z.string(),
  /** null = the bundle shipped inside the store build. */
  updateId: z.string().nullable(),
  /** Build day of the OTA update (YYYY-MM-DD), null for the store build. */
  updateDate: z.string().nullable(),
  usersToday: z.number().int(),
  usersLast7Days: z.number().int(),
  firstSeen: z.string(),
  lastSeen: z.string(),
});

export type InstanceAdminAppBundle = z.infer<typeof instanceAdminAppBundleSchema>;

export const instanceAdminAppBundlesResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(instanceAdminAppBundleSchema),
});

/** Wie weit das Sammeln der Sherpa-IDs aus dem Grünen Netz ist (Admin-Seite „Sherpa-ID"). */
export const instanceAdminSherpaIdCoverageSchema = z.object({
  /** Profile mit einer Grünes-Netz-Verknüpfung. */
  accounts: z.number().int(),
  withSherpaId: z.number().int(),
  /** Davon in den letzten 365 Tagen angemeldet. */
  active: z.number().int(),
  activeWithSherpaId: z.number().int(),
  /** Sherpa-IDs, die an mehr als einem Profil stehen. */
  duplicateSherpaIds: z.number().int(),
});

export type InstanceAdminSherpaIdCoverage = z.infer<typeof instanceAdminSherpaIdCoverageSchema>;

export const instanceAdminSherpaIdCoverageResponseSchema = z.object({
  success: z.boolean(),
  data: instanceAdminSherpaIdCoverageSchema,
});

export const instanceAdminOverviewErrorResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
