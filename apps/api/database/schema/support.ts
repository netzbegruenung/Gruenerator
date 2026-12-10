import {
  type FeedbackPageContext,
  type SupportSenderRole,
  type SupportThreadStatus,
} from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// See migrations/zz_20261206_support_threads.sql (FKs and CHECK constraints live there).
export const supportThreads = pgTable(
  'support_threads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id').notNull(),
    title: text('title').notNull(),
    status: text('status').$type<SupportThreadStatus>().notNull().default('open'),
    resolved_at: timestamp('resolved_at', { withTimezone: true }),
    last_message_at: timestamp('last_message_at', { withTimezone: true }),
    last_sender_role: text('last_sender_role').$type<SupportSenderRole>(),
    user_last_read_at: timestamp('user_last_read_at', { withTimezone: true }),
    admin_last_read_at: timestamp('admin_last_read_at', { withTimezone: true }),
    github_issue_number: integer('github_issue_number'),
    github_issue_url: text('github_issue_url'),
    github_issue_pending: boolean('github_issue_pending').notNull().default(false),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_support_threads_user').on(t.user_id, t.last_message_at.desc()),
    index('idx_support_threads_status').on(t.status, t.last_message_at.desc()),
  ]
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    thread_id: uuid('thread_id').notNull(),
    sender_id: uuid('sender_id'),
    sender_role: text('sender_role').$type<SupportSenderRole>().notNull(),
    body: text('body').notNull(),
    page_context: jsonb('page_context').$type<FeedbackPageContext>(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_support_messages_thread_created').on(t.thread_id, t.created_at)]
);

export const supportAttachments = pgTable(
  'support_attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    message_id: uuid('message_id').notNull(),
    mime: text('mime').notNull(),
    data: bytea('data').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_support_attachments_message').on(t.message_id)]
);

export type SupportThreadRow = InferSelectModel<typeof supportThreads>;
export type SupportMessageRow = InferSelectModel<typeof supportMessages>;
