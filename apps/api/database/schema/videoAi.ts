import {
  type VideoAiBrief,
  type VideoAiHighlight,
  type VideoAiPostTexts,
  type VideoAiRenderStatus,
  type VideoAiStatus,
} from '@gruenerator/contracts';
import { type InferSelectModel, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  type StoredVideoAiAnalysis,
  type StoredVideoAiInput,
  type StoredVideoAiThemes,
  type StoredVideoAiVersion,
} from '../../services/videoAi/projectTypes.js';

// See migrations/zz_20261111c_video_ai_projects.sql.
export const videoAiProjects = pgTable(
  'video_ai_projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id').notNull(),
    slug_suffix: varchar('slug_suffix', { length: 12 }).notNull(),
    title: text('title').notNull(),
    /** 'de-DE' | 'de-AT' — CHECK in the migration. */
    locale: varchar('locale', { length: 5 }).$type<'de-DE' | 'de-AT'>().notNull().default('de-DE'),
    brief: jsonb('brief').$type<VideoAiBrief>().notNull(),
    inputs: jsonb('inputs').$type<StoredVideoAiInput[]>().notNull(),
    /** videoAiStatusSchema — CHECK in the migration. */
    status: text('status').$type<VideoAiStatus>().notNull().default('queued'),
    error: text('error'),
    warnings: jsonb('warnings').$type<string[]>().notNull().default([]),
    analysis: jsonb('analysis').$type<StoredVideoAiAnalysis>(),
    versions: jsonb('versions').$type<StoredVideoAiVersion[]>().notNull().default([]),
    current_version: integer('current_version'),
    tree_units: integer('tree_units').notNull().default(0),
    tree_day: varchar('tree_day', { length: 10 }),
    /** Highlights mode: proposals of the long video. See zz_20261209b_video_ai_highlights.sql. */
    highlights: jsonb('highlights').$type<VideoAiHighlight[]>(),
    /** Topics of the raw material. See zz_20261226a_video_ai_themes.sql. */
    themes: jsonb('themes').$type<StoredVideoAiThemes>(),
    /** Child of a highlights project; SET NULL so it outlives the parent. */
    parent_project_id: uuid('parent_project_id').references((): AnyPgColumn => videoAiProjects.id, {
      onDelete: 'set null',
    }),
    handed_off_at: timestamp('handed_off_at', { withTimezone: true }),
    claim_at: timestamp('claim_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_video_ai_projects_user_created').on(t.user_id, t.created_at.desc()),
    uniqueIndex('uq_video_ai_projects_slug_suffix')
      .on(t.slug_suffix)
      .where(sql`deleted_at IS NULL`),
    index('idx_video_ai_projects_parent')
      .on(t.parent_project_id)
      .where(sql`deleted_at IS NULL`),
    index('idx_video_ai_projects_pending')
      .on(t.created_at)
      .where(sql`status IN ('queued', 'analyzing', 'cutting', 'designing')`),
  ]
);

export type VideoAiProjectRow = InferSelectModel<typeof videoAiProjects>;

// See migrations/zz_20261209a_video_ai_renders.sql.
export const videoAiRenders = pgTable(
  'video_ai_renders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    project_id: uuid('project_id')
      .notNull()
      .references(() => videoAiProjects.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull(),
    version: integer('version').notNull(),
    /** videoAiRenderStatusSchema — CHECK in the migration. */
    status: text('status').$type<VideoAiRenderStatus>().notNull().default('queued'),
    error: text('error'),
    video_share_token: text('video_share_token'),
    cover_share_token: text('cover_share_token'),
    post_texts: jsonb('post_texts').$type<VideoAiPostTexts>(),
    /** The person's own wording; wins over `post_texts`. */
    edited_texts: jsonb('edited_texts').$type<VideoAiPostTexts>(),
    cover_unit: text('cover_unit'),
    progress: smallint('progress').notNull().default(0),
    claim_at: timestamp('claim_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_video_ai_renders_project_created')
      .on(t.project_id, t.created_at.desc())
      .where(sql`deleted_at IS NULL`),
    uniqueIndex('uq_video_ai_renders_active')
      .on(t.project_id, t.version)
      .where(sql`deleted_at IS NULL AND status IN ('queued', 'rendering')`),
    index('idx_video_ai_renders_pending')
      .on(t.created_at)
      .where(sql`deleted_at IS NULL AND status IN ('queued', 'rendering')`),
  ]
);

export type VideoAiRenderRow = InferSelectModel<typeof videoAiRenders>;
