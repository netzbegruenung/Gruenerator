/**
 * Zod schemas for the Landesverband-Admin self-service surface (PR 2).
 * Every endpoint is scoped to one `:landesverbandId` and gated by
 * `requireLandesverbandAdmin` — see `landesverbandAdminContract`. Data-minimal
 * user list mirrors `AdminUserTable`'s fixed columns; `emailVerified` is a
 * display-only signal (see LandesverbandDerivationService's email-domain
 * comment), never a write.
 */
import { z } from 'zod';

import { landesverbandCountrySchema } from './landesverbaende.js';

export const landesverbandAdminErrorResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

export const landesverbandAdminSuccessResponseSchema = z.object({
  success: z.boolean(),
});

export const myLandesverbandScopeSchema = z.object({
  id: z.string(),
  name: z.string(),
  country: landesverbandCountrySchema,
  /** `true` = eigene Zeile in `landesverband_admins`; `false` = nur über die
   * Instanz-Admin-Rolle erreichbar. Optional für ältere Server. */
  assigned: z.boolean().optional(),
});

export const myLandesverbandScopesResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(myLandesverbandScopeSchema),
});

export const landesverbandDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  country: landesverbandCountrySchema,
  greetingText: z.string().nullable(),
  memberCount: z.number(),
});

export const landesverbandDetailResponseSchema = z.object({
  success: z.boolean(),
  data: landesverbandDetailSchema,
});

export const updateLandesverbandGreetingBodySchema = z.object({
  greetingText: z.string().max(2000).nullable(),
});

export const landesverbandSkillEntrySchema = z.object({
  mention: z.string(),
  title: z.string(),
  skillCategory: z.string().nullable(),
  hiddenGlobally: z.boolean(),
  hiddenForLv: z.boolean(),
  /** Gehört das Rezept diesem Landesverband (PM Hessen …)? Optional für ältere Server. */
  ownedByLv: z.boolean().optional(),
  /** „Vorgaben des Landesverbands" zu diesem Rezept. */
  lvNote: z.string().nullable().optional(),
});

export const landesverbandSkillsResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(landesverbandSkillEntrySchema),
});

export const setLandesverbandSkillHiddenBodySchema = z.object({
  hidden: z.boolean(),
});

export const landesverbandUserSummarySchema = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  joinedAt: z.string().nullable(),
  emailVerified: z.boolean(),
});

export const landesverbandUsersResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(landesverbandUserSummarySchema),
});

// ─── Inhalte, die LV-Admins für die Rezepte pflegen ────────────────────────

export const LANDESVERBAND_RECIPE_NOTE_MAX = 4000;

export const landesverbandSituationSchema = z.object({
  headOfGovernment: z.string().trim().max(200).nullable(),
  coalition: z.string().trim().max(200).nullable(),
  inStateParliament: z.boolean().nullable(),
});

export const landesverbandSpokespersonInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  roleTitle: z.string().trim().min(1).max(160),
  note: z.string().trim().max(300).nullable(),
});

export const landesverbandSpokespersonSchema = landesverbandSpokespersonInputSchema.extend({
  id: z.string(),
});

export const landesverbandContentSchema = z.object({
  situation: landesverbandSituationSchema,
  spokespeople: z.array(landesverbandSpokespersonSchema),
});

export const landesverbandContentResponseSchema = z.object({
  success: z.boolean(),
  data: landesverbandContentSchema,
});

export const replaceLandesverbandSpokespeopleBodySchema = z.object({
  spokespeople: z.array(landesverbandSpokespersonInputSchema).max(12),
});

export const setLandesverbandRecipeNoteBodySchema = z.object({
  note: z.string().max(LANDESVERBAND_RECIPE_NOTE_MAX).nullable(),
});

export const landesverbandRecipeShareSchema = z.object({
  textFormId: z.string(),
  title: z.string(),
  mention: z.string(),
  ownerName: z.string().nullable(),
  sourceGroupName: z.string().nullable(),
  sharedAt: z.string(),
});

export const landesverbandShareCandidateSchema = z.object({
  textFormId: z.string(),
  title: z.string(),
  mention: z.string(),
  groupId: z.string().nullable(),
  groupName: z.string().nullable(),
  isPrivate: z.boolean(),
});

export const landesverbandRecipeSharesResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    shared: z.array(landesverbandRecipeShareSchema),
    candidates: z.array(landesverbandShareCandidateSchema),
  }),
});

export const addLandesverbandRecipeShareBodySchema = z.object({
  textFormId: z.string().uuid(),
});

export type LandesverbandSituation = z.infer<typeof landesverbandSituationSchema>;
export type LandesverbandSpokesperson = z.infer<typeof landesverbandSpokespersonSchema>;
export type LandesverbandSpokespersonInput = z.infer<typeof landesverbandSpokespersonInputSchema>;
export type LandesverbandContent = z.infer<typeof landesverbandContentSchema>;
export type LandesverbandRecipeShare = z.infer<typeof landesverbandRecipeShareSchema>;
export type LandesverbandShareCandidate = z.infer<typeof landesverbandShareCandidateSchema>;
