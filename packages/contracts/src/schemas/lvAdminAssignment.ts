/**
 * Zod schemas for the Hauptgrünerator-Super-Admin's paginated, searchable
 * user picker (used to assign someone as a Landesverband-Admin). Fields are
 * kept deliberately minimal — no chat content, no unrelated profile data —
 * per the data-minimalism requirement on every admin-facing user list.
 */
import { z } from 'zod';

export const adminUserSummarySchema = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  isAdmin: z.boolean(),
  joinedAt: z.string().nullable(),
});

export const adminUserSearchResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(adminUserSummarySchema),
  nextCursor: z.string().nullable(),
});

export const adminUserSearchErrorResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

export const LV_ROLE_KEYS = [
  'landesgeschaeftsstelle',
  'landtagsfraktion',
  'mdl-buero',
  'at-landesorganisation',
  'at-landtagsklub',
  'at-lt-abgeordnetenbuero',
] as const;
export const lvRoleKeySchema = z.enum(LV_ROLE_KEYS);
export type LvRoleKey = z.infer<typeof lvRoleKeySchema>;

export const assignLvRoleSchema = z.object({
  userId: z.string().uuid(),
  role: lvRoleKeySchema,
  addToProject: z.boolean(),
  makePrimary: z.boolean(),
});
export type AssignLvRole = z.infer<typeof assignLvRoleSchema>;

export const lvPeopleSchema = z.object({
  options: z.array(z.object({ key: lvRoleKeySchema, label: z.string() })),
  primaryId: z.string().nullable(),
  projectAvailable: z.boolean(),
  selectedUserInProject: z.boolean(),
  people: z.array(
    z.object({
      userId: z.string(),
      displayName: z.string().nullable(),
      email: z.string().nullable(),
      role: z.string(),
      assignmentId: z.string().nullable(),
      assignedBy: z.string().nullable(),
      assignedAt: z.string().nullable(),
      createdRole: z.boolean(),
      projectMember: z.boolean(),
    })
  ),
});
export type LvPeople = z.infer<typeof lvPeopleSchema>;
