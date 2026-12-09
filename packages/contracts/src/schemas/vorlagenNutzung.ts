/**
 * Which design Vorlagen are used — an anonymous per-day tally for the
 * instance-admin statistics. The row is (day, art, vorlage id, count): no user
 * id, no canvas id, no content. Written by `POST /api/sharepic-vorlagen/nutzung`
 * (the client, where a Vorlage is applied in the browser) and server-side where
 * the server applies one itself (chat sharepic, deck generation, document from
 * a user Vorlage). Read by `GET /api/auth/admin/statistics/vorlagen`.
 */
import { z } from 'zod';

/**
 * What kind of Vorlage was used. The catalogue kinds name an entry of the
 * Grünerator catalogue (`services/sharepicVorlagen/catalog.ts`); `folie` names a
 * deck style (`DECK_STIL_IDS`), because a slide added in the editor knows only
 * its style. `nutzer` is a public user Vorlage (`user_templates`); a Vorlage
 * that is not public — or a person's own design reused as one — is counted as
 * `privat`, without its id, so its title never reaches the admin view.
 */
export const vorlageNutzungArtSchema = z.enum([
  'sharepic',
  'seite',
  'canvas',
  'print',
  'block',
  'folie',
  'nutzer',
  'privat',
]);
export type VorlageNutzungArt = z.infer<typeof vorlageNutzungArtSchema>;

export const recordVorlageNutzungBodySchema = z.object({
  art: vorlageNutzungArtSchema,
  /** The Vorlage's id; ignored for `privat`. */
  id: z.string().max(120),
});
export type RecordVorlageNutzungBody = z.infer<typeof recordVorlageNutzungBodySchema>;

export const recordVorlageNutzungResponseSchema = z.object({
  /** False when the id named no Vorlage of that kind; nothing was counted then. */
  counted: z.boolean(),
});

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const vorlagenNutzungQuerySchema = z.object({
  /** Inclusive, YYYY-MM-DD. Omitted = since the first count. */
  from: isoDay.optional(),
  /** Inclusive, YYYY-MM-DD. Omitted = today. */
  to: isoDay.optional(),
});
export type VorlagenNutzungQuery = z.infer<typeof vorlagenNutzungQuerySchema>;

export const vorlageNutzungItemSchema = z.object({
  art: vorlageNutzungArtSchema,
  /** Empty for `privat`. */
  id: z.string(),
  /** Null when the Vorlage is gone from the catalogue or no longer public. */
  titel: z.string().nullable(),
  /** The catalogue entry's country; null where a Vorlage has none. */
  locale: z.enum(['de-DE', 'de-AT']).nullable(),
  count: z.number().int().nonnegative(),
});
export type VorlageNutzungItem = z.infer<typeof vorlageNutzungItemSchema>;

export const getVorlagenNutzungResponseSchema = z.object({
  success: z.literal(true),
  from: isoDay,
  to: isoDay,
  /** First day with a count; null before the first one. */
  since: isoDay.nullable(),
  generated_at: z.string(),
  /** Most used first. */
  items: z.array(vorlageNutzungItemSchema),
});
export type GetVorlagenNutzungResponseDto = z.infer<typeof getVorlagenNutzungResponseSchema>;
