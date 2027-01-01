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
import { notebookSourcePrioritySchema } from './notebookCollections.js';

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
  memberCount: z.number(),
});

export const landesverbandDetailResponseSchema = z.object({
  success: z.boolean(),
  data: landesverbandDetailSchema,
});

/**
 * Wen eine Vorgabe oder eine LV-weite Freigabe erreicht:
 * - `members`: alle, deren Profil zu diesem Landesverband gehört
 *   (`profiles.landesverband_id`, also auch KV/OV im Bundesland)
 * - `lgs`: nur die Landesgeschäftsstelle — aktive Mitglieder des LV-Projekts
 *   (`groups.auto_landesverband`), in das nur mit bestätigter LV-Mail oder
 *   Einladung kommt, wer die Rolle trägt
 */
export const landesverbandAudienceSchema = z.enum(['members', 'lgs']);
export type LandesverbandAudience = z.infer<typeof landesverbandAudienceSchema>;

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
  lvNoteAudience: landesverbandAudienceSchema.nullable().optional(),
  /** Wie viele Abschnitte der Verband an diesem Rezept bearbeiten kann (nur eigene Rezepte). */
  editableSections: z.number().optional(),
  /** Wie viele davon er überschrieben hat. */
  customizedSections: z.number().optional(),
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
  audience: landesverbandAudienceSchema.default('members'),
});

export const landesverbandRecipeShareSchema = z.object({
  textFormId: z.string(),
  title: z.string(),
  mention: z.string(),
  ownerName: z.string().nullable(),
  sourceGroupName: z.string().nullable(),
  audience: landesverbandAudienceSchema,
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
  audience: landesverbandAudienceSchema.default('members'),
});

// ─── Abschnitte eines eigenen Rezepts ───────────────────────────────────────

export const LANDESVERBAND_RECIPE_SECTION_MAX = 8000;

export const landesverbandRecipeSectionSchema = z.object({
  key: z.string(),
  title: z.string(),
  /** Grünerator-Vorlage aus dem internen Repo. */
  defaultText: z.string(),
  /** Text des Landesverbands; `null` = es gilt die Vorlage. */
  lvText: z.string().nullable(),
  updatedAt: z.string().nullable(),
  updatedByName: z.string().nullable(),
  /** Die Vorlage hat sich geändert, seit der Verband den Abschnitt überschrieben hat. */
  defaultChanged: z.boolean(),
});

export const landesverbandRecipeSectionHistoryEntrySchema = z.object({
  sectionKey: z.string(),
  /** `null` = auf die Vorlage zurückgesetzt. */
  text: z.string().nullable(),
  createdAt: z.string(),
  byName: z.string().nullable(),
});

export const landesverbandRecipeSectionsResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    mention: z.string(),
    title: z.string(),
    sections: z.array(landesverbandRecipeSectionSchema),
    history: z.array(landesverbandRecipeSectionHistoryEntrySchema),
  }),
});

export const setLandesverbandRecipeSectionBodySchema = z.object({
  /** `null` oder leer = zurück auf die Vorlage. */
  text: z.string().max(LANDESVERBAND_RECIPE_SECTION_MAX).nullable(),
});

export type LandesverbandRecipeSection = z.infer<typeof landesverbandRecipeSectionSchema>;
export type LandesverbandRecipeSectionHistoryEntry = z.infer<
  typeof landesverbandRecipeSectionHistoryEntrySchema
>;

export type LandesverbandSituation = z.infer<typeof landesverbandSituationSchema>;
export type LandesverbandSpokesperson = z.infer<typeof landesverbandSpokespersonSchema>;
export type LandesverbandSpokespersonInput = z.infer<typeof landesverbandSpokespersonInputSchema>;
export type LandesverbandContent = z.infer<typeof landesverbandContentSchema>;
export type LandesverbandRecipeShare = z.infer<typeof landesverbandRecipeShareSchema>;
export type LandesverbandShareCandidate = z.infer<typeof landesverbandShareCandidateSchema>;

// ── Notebook: Kategorie-Prioritäten ─────────────────────────────────────────

export const landesverbandCategoryPrioritySchema = z.object({
  contentType: z.string(),
  documentCount: z.number(),
  priority: notebookSourcePrioritySchema,
});

export const landesverbandCategoryPrioritiesResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({ categories: z.array(landesverbandCategoryPrioritySchema) }),
});

export const setLandesverbandCategoryPriorityBodySchema = z.object({
  priority: notebookSourcePrioritySchema,
});
