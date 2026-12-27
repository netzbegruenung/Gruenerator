import { type CalendarColor } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { date, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Indexes and CHECKs: migrations/zz_20261231_calendar_events.sql.
export const calendars = pgTable('calendars', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  name: text('name').notNull(),
  color: text('color').$type<CalendarColor>().notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const calendarEvents = pgTable('calendar_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  group_id: uuid('group_id'),
  calendar_id: uuid('calendar_id'),
  title: text('title').notNull(),
  location: text('location'),
  description: text('description'),
  starts_at: timestamp('starts_at', { withTimezone: true }),
  ends_at: timestamp('ends_at', { withTimezone: true }),
  first_day: date('first_day'),
  last_day: date('last_day'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deleted_at: timestamp('deleted_at', { withTimezone: true }),
});

export type CalendarRow = InferSelectModel<typeof calendars>;
export type CalendarEventRow = InferSelectModel<typeof calendarEvents>;
