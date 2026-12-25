import { type SchedulePollLinkAccess, type SchedulePollVote } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { date, pgTable, primaryKey, text, time, timestamp, uuid } from 'drizzle-orm/pg-core';

// Indexes and CHECKs: migrations/zz_20261228_schedule_polls.sql.
export const schedulePolls = pgTable('schedule_polls', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  share_token: text('share_token').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  location: text('location'),
  link_access: text('link_access').$type<SchedulePollLinkAccess>().notNull().default('account'),
  closes_on: date('closes_on'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deleted_at: timestamp('deleted_at', { withTimezone: true }),
});

export const schedulePollOptions = pgTable('schedule_poll_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  poll_id: uuid('poll_id').notNull(),
  day: date('day').notNull(),
  start_time: time('start_time'),
  end_time: time('end_time'),
  chosen_at: timestamp('chosen_at', { withTimezone: true }),
});

export const schedulePollAnswers = pgTable('schedule_poll_answers', {
  id: uuid('id').primaryKey().defaultRandom(),
  poll_id: uuid('poll_id').notNull(),
  user_id: uuid('user_id'),
  guest_name: text('guest_name'),
  guest_secret_hash: text('guest_secret_hash'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const schedulePollVotes = pgTable(
  'schedule_poll_votes',
  {
    answer_id: uuid('answer_id').notNull(),
    option_id: uuid('option_id').notNull(),
    vote: text('vote').$type<SchedulePollVote>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.answer_id, t.option_id] })]
);

export type SchedulePollRow = InferSelectModel<typeof schedulePolls>;
export type SchedulePollOptionRow = InferSelectModel<typeof schedulePollOptions>;
