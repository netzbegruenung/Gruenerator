import {
  type FriendCloudFolder,
  type FriendFeedback,
  type FriendLandesverband,
  type FriendPausedReason,
  type FriendPlatform,
  type FriendRunOutcome,
  type FriendSuggestionKind,
  type FriendTone,
  type SharepicVariant,
  type SocialImportKind,
  type SocialImportPlatform,
} from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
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
    // Merkmale des Vorschlags: `migrations/zz_20261213a_friend_signals.sql`.
    kind: text('kind').$type<FriendSuggestionKind>(),
    topic: text('topic'),
    landesverband: text('landesverband'),
    locale: text('locale').$type<'de-DE' | 'de-AT'>(),
    sharepic_variant_id: text('sharepic_variant_id'),
    // `migrations/zz_20261227a_friend_frame.sql`.
    opened_at: timestamp('opened_at', { withTimezone: true }),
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
    // `sharepic`, `anniversaries`, `landesverband`, `platforms`, `posts_for` und
    // `account` liest und schreibt niemand mehr: sie stehen in `own`.
    sharepic: boolean('sharepic').notNull().default(false),
    run_hour: smallint('run_hour'),
    anniversaries: boolean('anniversaries').notNull().default(true),
    landesverband: text('landesverband').$type<FriendLandesverband>(),
    platforms: text('platforms').array().$type<FriendPlatform[]>().notNull(),
    tone: text('tone').$type<FriendTone>().notNull().default('locker'),
    posts_for: text('posts_for'),
    account: text('account'),
    // Eigene Quellen: `migrations/zz_20261224a_friend_personal_sources.sql`.
    read_boards: boolean('read_boards').notNull().default(false),
    cloud_folders: jsonb('cloud_folders').$type<FriendCloudFolder[]>().notNull(),
    read_calendar: boolean('read_calendar').notNull().default(false),
    connector_id: uuid('connector_id'),
    // Rahmen je Friend: `migrations/zz_20261227a_friend_frame.sql`.
    push: boolean('push').notNull().default(true),
    weekdays: smallint('weekdays').array().notNull(),
    /** Was nur dieser Friend hat; die Form steht in `friendOwnSettingsSchemas`. */
    own: jsonb('own').$type<unknown>().notNull(),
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
 * Die vom Friend entworfenen Sharepics: Merkmale als Spalten, die Variante als JSON.
 * Thema, Art, Landesverband und Locale stehen in `friend_runs` (Join).
 * DDL: `migrations/zz_20261213b_friend_sharepics.sql`.
 */
export const friendSharepics = pgTable('friend_sharepics', {
  variant_id: text('variant_id').primaryKey(),
  user_id: uuid('user_id').notNull(),
  friend_id: text('friend_id').notNull(),
  day: date('day', { mode: 'string' }).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  canvas_type: text('canvas_type').notNull(),
  brand: text('brand'),
  format: text('format'),
  thema: text('thema'),
  slide_count: integer('slide_count').notNull(),
  background_kind: text('background_kind').notNull(),
  item_types: text('item_types').array().$type<string[]>().notNull(),
  text: text('text').notNull(),
  text_chars: integer('text_chars').notNull(),
  variant: jsonb('variant').$type<SharepicVariant>().notNull(),
});
export type FriendSharepicRow = InferSelectModel<typeof friendSharepics>;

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

/**
 * Kopierte Social-Posts, geteilt nach Einwilligung (`profiles.friends_share_consent`).
 * FK auf Nachricht und Profil kaskadieren. See `services/friendsCommunity/`.
 * DDL: `migrations/zz_20270103_friend_community_posts.sql`.
 */
export const friendCommunityPosts = pgTable(
  'friend_community_posts',
  {
    message_id: uuid('message_id').primaryKey(),
    user_id: uuid('user_id').notNull(),
    content: text('content').notNull(),
    /** Mention des Social-Rezepts, mit dem der Post entstand. */
    recipe: text('recipe').notNull(),
    locale: text('locale').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_friend_community_posts_created').on(t.created_at, t.message_id),
    index('idx_friend_community_posts_user').on(t.user_id),
  ]
);
export type FriendCommunityPostRow = InferSelectModel<typeof friendCommunityPosts>;
