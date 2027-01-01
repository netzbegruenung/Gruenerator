/**
 * Zod schemas for app push device registration (`/api/push/devices`).
 *
 * The device sends its native APNs/FCM token and a 32-byte key it generated
 * itself. The server encrypts every push with that key (AES-256-GCM), so
 * Apple and Google only ever carry ciphertext. Wire format is F0 once an app
 * ships against it: add fields, never rename.
 */
import { z } from 'zod';

export const pushPlatformSchema = z.enum(['ios', 'android']);
export type PushPlatform = z.infer<typeof pushPlatformSchema>;

/** Which APNs host serves the token: dev-client builds get sandbox tokens. */
export const apnsEnvironmentSchema = z.enum(['production', 'sandbox']);
export type ApnsEnvironment = z.infer<typeof apnsEnvironmentSchema>;

/** Standard base64 of exactly 32 bytes (44 chars incl. one `=`). */
const pushKeySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'key must be 32 bytes, base64');

/**
 * Version of the consent text the app shows before push (Art. 9(2)(a) and,
 * for Apple, Art. 49(1)(a) GDPR; `PushSettingsSection.tsx` in the app). A new
 * text gets a new value; the policy section „Push-Mitteilungen“ names it.
 */
export const PUSH_CONSENT_VERSION = '2026-12-21';

/**
 * The consent behind a registration (Art. 7(1) GDPR proof). `givenAt` is null
 * only right after the person pressed „Zustimmen“: the server stamps its own
 * time and returns it. Every later registration of the same device (token
 * rotation, heartbeat) sends that stamp back, so a new row never claims a
 * consent that was not given at that moment.
 */
export const pushConsentSchema = z.object({
  version: z.string().min(1).max(32),
  givenAt: z.iso.datetime({ offset: true }).nullable(),
});
export type PushConsent = z.infer<typeof pushConsentSchema>;

export const registerPushDeviceBodySchema = z
  .object({
    platform: pushPlatformSchema,
    token: z.string().min(1).max(4096),
    key: pushKeySchema,
    apnsEnvironment: apnsEnvironmentSchema.nullable(),
    consent: pushConsentSchema,
  })
  .refine((b) => (b.platform === 'ios') === (b.apnsEnvironment !== null), {
    message: 'apnsEnvironment is required for ios and must be null for android',
    path: ['apnsEnvironment'],
  });
export type RegisterPushDeviceBody = z.infer<typeof registerPushDeviceBodySchema>;

export const registerPushDeviceResponseSchema = z.object({
  id: z.string().uuid(),
  /** When the consent was given (server time), to send back on re-registration. */
  consentedAt: z.iso.datetime({ offset: true }),
});

export const pushDeviceParamsSchema = z.object({ id: z.string().uuid() });

/** What Apple/Google answered to a test push; `reason` is null when it was accepted. */
export const pushTestResponseSchema = z.object({
  sent: z.boolean(),
  reason: z.string().nullable(),
});

export const pushOkResponseSchema = z.object({ success: z.literal(true) });

export const pushErrorResponseSchema = z.object({ message: z.string() });
