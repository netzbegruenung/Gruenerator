import { type CalendarFeedSource, type CalendarSubscription } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Indexes and CHECKs: the migrations zz_20261230*_calendar_*.sql.
export const calendarSubscriptions = pgTable('calendar_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').$type<CalendarSubscription['kind']>().notNull(),
  content_encrypted: text('content_encrypted').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type CalendarSubscriptionRow = InferSelectModel<typeof calendarSubscriptions>;

export const calendarFeeds = pgTable('calendar_feeds', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  /** null is „Mein Kalender“, otherwise the calendar of this project. */
  group_id: uuid('group_id'),
  sources: text('sources').array().$type<CalendarFeedSource[]>().notNull(),
  token_hash: text('token_hash').notNull(),
  token_encrypted: text('token_encrypted').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type CalendarFeedRow = InferSelectModel<typeof calendarFeeds>;
