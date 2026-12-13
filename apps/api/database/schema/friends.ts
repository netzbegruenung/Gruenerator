import {
  type FriendFeedback,
  type FriendLandesverband,
  type FriendPausedReason,
  type FriendPlatform,
  type FriendRunOutcome,
  type FriendTone,
  type SocialImportKind,
  type SocialImportPlatform,
} from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Ledger der proaktiven Friend-Läufe: eine Zeile je Person, Friend und
 * Kalendertag (Europe/Berlin). Der Primärschlüssel ist der Claim.
 * DDL: `migrations/zz_20261208b_friends.sql`.
 */
export const friendRuns = pgTable(
  'friend_runs',
  {
    user_id: uuid('user_id').notNull(),
    friend_id: text('friend_id').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    outcome: text('outcome').$type<FriendRunOutcome | 'pending'>().notNull(),
    reason: text('reason'),
    refs: jsonb('refs').$type<string[]>().notNull(),
    thread_id: uuid('thread_id'),
    attempts: integer('attempts').notNull().default(1),
    seen: jsonb('seen').$type<string[]>().notNull(),
    message_id: uuid('message_id'),
    feedback: text('feedback').$type<FriendFeedback>(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.friend_id, t.day] })]
);
export type FriendRunRow = InferSelectModel<typeof friendRuns>;

/**
 * Ob und wie sich ein Friend von selbst meldet. Fehlt die Zeile, meldet er sich
 * mit den Vorgaben der Spalten.
 * DDL: `migrations/zz_20261208c_friends_robustness.sql`.
 */
export const friendPrefs = pgTable(
  'friend_prefs',
  {
    user_id: uuid('user_id').notNull(),
    friend_id: text('friend_id').notNull(),
    proactive: boolean('proactive').notNull().default(true),
    paused_reason: text('paused_reason').$type<FriendPausedReason>(),
    // Einstellungen: `migrations/zz_20261210c_friend_prefs_settings.sql`.
    email: boolean('email').notNull().default(false),
    sharepic: boolean('sharepic').notNull().default(false),
    run_hour: smallint('run_hour'),
    anniversaries: boolean('anniversaries').notNull().default(true),
    landesverband: text('landesverband').$type<FriendLandesverband>(),
    platforms: text('platforms').array().$type<FriendPlatform[]>().notNull(),
    tone: text('tone').$type<FriendTone>().notNull().default('locker'),
    posts_for: text('posts_for'),
    account: text('account'),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.friend_id] })]
);
export type FriendPrefsRow = InferSelectModel<typeof friendPrefs>;

/**
 * Vorgaben eines Projekts für einen Friend (wofür gepostet wird, Account,
 * Landesverband). Gelten für jede Person, deren Friend-Thread in diesem Projekt
 * liegt, solange sie keinen eigenen Wert setzt.
 * DDL: `migrations/zz_20261210d_friend_project_defaults.sql`.
 */
export const friendProjectDefaults = pgTable(
  'friend_project_defaults',
  {
    group_id: uuid('group_id').notNull(),
    friend_id: text('friend_id').notNull(),
    posts_for: text('posts_for'),
    account: text('account'),
    landesverband: text('landesverband').$type<FriendLandesverband>(),
    updated_by: uuid('updated_by'),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.group_id, t.friend_id] })]
);
export type FriendProjectDefaultsRow = InferSelectModel<typeof friendProjectDefaults>;

/**
 * Eigene Posts einer Person aus dem Daten-Export einer Plattform (Instagram).
 * DDL: `migrations/zz_20261213b_user_social_import.sql`.
 */
export const userSocialPosts = pgTable(
  'user_social_posts',
  {
    user_id: uuid('user_id').notNull(),
    platform: text('platform').$type<SocialImportPlatform>().notNull(),
    post_key: text('post_key').notNull(),
    kind: text('kind').$type<SocialImportKind>().notNull(),
    caption: text('caption').notNull().default(''),
    media_count: smallint('media_count').notNull().default(1),
    published_at: timestamp('published_at', { withTimezone: true }).notNull(),
    imported_at: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.platform, t.post_key] })]
);
export type UserSocialPostRow = InferSelectModel<typeof userSocialPosts>;

/**
 * Kennzahlen-Dateien des Exports als Beschriftung-Wert-Paare; ein neuer Import ersetzt sie.
 * DDL: `migrations/zz_20261213b_user_social_import.sql`.
 */
export const userSocialInsights = pgTable(
  'user_social_insights',
  {
    user_id: uuid('user_id').notNull(),
    platform: text('platform').$type<SocialImportPlatform>().notNull(),
    file: text('file').notNull(),
    entries: jsonb('entries').$type<{ label: string; value: string }[]>().notNull(),
    imported_at: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.platform, t.file] })]
);
export type UserSocialInsightRow = InferSelectModel<typeof userSocialInsights>;
