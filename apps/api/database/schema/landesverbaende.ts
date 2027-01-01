import { type LvRoleKey, type LandesverbandAudience } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { profiles } from './core.js';

// F1 registry: `id` is the slugified Bundesland/Landesorganisation name (see
// `slugifyName` in packages/shared/src/utils/slug.ts — the same function the
// derivation service uses to translate `profile.roles[].bundesland` labels
// into this id). Never renamed once seeded.
export const landesverbaende = pgTable('landesverbaende', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  country: text('country').notNull(),
  email_domains: text('email_domains').array().notNull().default([]),
  greeting_text: text('greeting_text'),
  // „Lage im Land" für {{lv:lage}} in den Rezepten; NULL = nicht gepflegt.
  head_of_government: text('head_of_government'),
  coalition: text('coalition'),
  in_state_parliament: boolean('in_state_parliament'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Landesverband = InferSelectModel<typeof landesverbaende>;

// Who administers which Landesverband. A super-admin (`profiles.is_admin`)
// grants/revokes rows here — an LV-admin can never create their own.
export const landesverbandAdmins = pgTable(
  'landesverband_admins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    assigned_by: uuid('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    assigned_at: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index('idx_landesverband_admins_user_id').on(table.user_id),
    lvUserUnique: unique('landesverband_admins_lv_user_unique').on(
      table.landesverband_id,
      table.user_id
    ),
  })
);

export type LandesverbandAdmin = InferSelectModel<typeof landesverbandAdmins>;

// LV-scoped hide layer, layered on top of the instance-wide `admin_hidden_skills`
// (see AdminHiddenSkillsService.getEffectiveHiddenSkillMentions). Same
// hidden-≠-blocked principle: a row only affects discovery, not `@mention`
// resolution.
export const landesverbandHiddenSkills = pgTable(
  'landesverband_hidden_skills',
  {
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    skill_mention: text('skill_mention').notNull(),
    hidden_at: timestamp('hidden_at', { withTimezone: true }).notNull().defaultNow(),
    hidden_by: uuid('hidden_by').references(() => profiles.id, { onDelete: 'set null' }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.landesverband_id, table.skill_mention] }),
    lvIdx: index('idx_landesverband_hidden_skills_lv').on(table.landesverband_id),
  })
);

export type LandesverbandHiddenSkill = InferSelectModel<typeof landesverbandHiddenSkills>;

// Zitatgeber*innen für {{lv:zitatgeber}} in den Partei-Rezepten des Verbands.
// Gepflegt von LV-Admins im Einstellungsreiter; nur aktuelle Personen.
export const landesverbandSpokespeople = pgTable(
  'landesverband_spokespeople',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    role_title: text('role_title').notNull(),
    note: text('note'),
    position: integer('position').notNull().default(0),
    updated_by: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    lvIdx: index('idx_landesverband_spokespeople_lv').on(table.landesverband_id, table.position),
  })
);

export type LandesverbandSpokesperson = InferSelectModel<typeof landesverbandSpokespeople>;

// „Vorgaben des Landesverbands" je Rezept: an den Rezeptrumpf angehängt
// (services/recipes/resolveRecipeBody.ts), auch an persönliche Fassungen.
export const landesverbandRecipeNotes = pgTable(
  'landesverband_recipe_notes',
  {
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    skill_mention: text('skill_mention').notNull(),
    note: text('note').notNull(),
    // 'members' | 'lgs' — siehe landesverbandAudienceSchema
    audience: text('audience').$type<LandesverbandAudience>().notNull().default('members'),
    updated_by: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.landesverband_id, table.skill_mention] }),
  })
);

export type LandesverbandRecipeNote = InferSelectModel<typeof landesverbandRecipeNotes>;

// Abschnitte eines LV-Rezepts, die der Verband überschrieben hat
// (services/landesverband/recipeSections.ts). Die Vorlage steht im internen Repo.
export const landesverbandRecipeSections = pgTable(
  'landesverband_recipe_sections',
  {
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    skill_mention: text('skill_mention').notNull(),
    section_key: text('section_key').notNull(),
    body: text('body').notNull(),
    base_hash: text('base_hash').notNull(),
    updated_by: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({
      columns: [table.landesverband_id, table.skill_mention, table.section_key],
    }),
  })
);

export type LandesverbandRecipeSection = InferSelectModel<typeof landesverbandRecipeSections>;

// Jede Änderung eines Abschnitts; `body` NULL = auf die Vorlage zurückgesetzt.
export const landesverbandRecipeSectionHistory = pgTable(
  'landesverband_recipe_section_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    skill_mention: text('skill_mention').notNull(),
    section_key: text('section_key').notNull(),
    body: text('body'),
    updated_by: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    recipeIdx: index('idx_landesverband_recipe_section_history_recipe').on(
      table.landesverband_id,
      table.skill_mention,
      table.created_at
    ),
  })
);

export type LandesverbandRecipeSectionHistory = InferSelectModel<
  typeof landesverbandRecipeSectionHistory
>;

// Eigene Rezepte (user_text_forms), die ein LV-Admin mit dem ganzen Verband
// teilt. FKs auf user_text_forms/groups stehen nur in der SQL-Migration.
export const landesverbandRecipeShares = pgTable(
  'landesverband_recipe_shares',
  {
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    text_form_id: uuid('text_form_id').notNull(),
    shared_by: uuid('shared_by').references(() => profiles.id, { onDelete: 'set null' }),
    source_group_id: uuid('source_group_id'),
    audience: text('audience').$type<LandesverbandAudience>().notNull().default('members'),
    shared_at: timestamp('shared_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.landesverband_id, table.text_form_id] }),
    formIdx: index('idx_landesverband_recipe_shares_form').on(table.text_form_id),
  })
);

export type LandesverbandRecipeShare = InferSelectModel<typeof landesverbandRecipeShares>;

// Priorität je Kategorie (`content_type`) im LV-Notebook. Nur high/low stehen
// hier; Normal ist die fehlende Zeile (services/landesverband/categoryPriorities.ts).
export const landesverbandCategoryPriorities = pgTable(
  'landesverband_category_priorities',
  {
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    content_type: text('content_type').notNull(),
    priority: text('priority').$type<'high' | 'low'>().notNull(),
    updated_by: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.landesverband_id, table.content_type] }),
  })
);

export type LandesverbandCategoryPriority = InferSelectModel<
  typeof landesverbandCategoryPriorities
>;

export const landesverbandRoleAssignments = pgTable(
  'landesverband_role_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    landesverband_id: text('landesverband_id')
      .notNull()
      .references(() => landesverbaende.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role_key: text('role_key').notNull().$type<LvRoleKey>(),
    role_label: text('role_label').notNull(),
    bundesland: text('bundesland').notNull(),
    created_role: boolean('created_role').notNull(),
    assigned_by: uuid('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    assigned_at: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uniqueRole: unique('lv_role_user_unique').on(
      table.user_id,
      table.landesverband_id,
      table.role_key
    ),
  })
);
export type LandesverbandRoleAssignment = InferSelectModel<typeof landesverbandRoleAssignments>;
