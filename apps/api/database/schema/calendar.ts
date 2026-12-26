import { type CalendarSubscription } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Indexes and CHECKs: migrations/zz_20261230_calendar_subscriptions.sql.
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
