import {
  type FriendFeedback,
  type FriendPausedReason,
  type FriendRunOutcome,
} from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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
 * Ob sich ein Friend von selbst meldet. Fehlt die Zeile, meldet er sich.
 * DDL: `migrations/zz_20261208c_friends_robustness.sql`.
 */
export const friendPrefs = pgTable(
  'friend_prefs',
  {
    user_id: uuid('user_id').notNull(),
    friend_id: text('friend_id').notNull(),
    proactive: boolean('proactive').notNull().default(true),
    paused_reason: text('paused_reason').$type<FriendPausedReason>(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.friend_id] })]
);
export type FriendPrefsRow = InferSelectModel<typeof friendPrefs>;
