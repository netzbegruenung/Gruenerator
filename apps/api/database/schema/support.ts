import { type FeedbackPageContext, type SupportSenderRole } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { customType, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// See migrations/zz_20261206_support_chats.sql (FKs and CHECK constraints live there).
export const supportChats = pgTable(
  'support_chats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id').notNull().unique(),
    last_message_at: timestamp('last_message_at', { withTimezone: true }),
    last_sender_role: text('last_sender_role').$type<SupportSenderRole>(),
    user_last_read_at: timestamp('user_last_read_at', { withTimezone: true }),
    admin_last_read_at: timestamp('admin_last_read_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_support_chats_last_message').on(t.last_message_at.desc())]
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat_id: uuid('chat_id').notNull(),
    sender_id: uuid('sender_id'),
    sender_role: text('sender_role').$type<SupportSenderRole>().notNull(),
    body: text('body').notNull(),
    page_context: jsonb('page_context').$type<FeedbackPageContext>(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_support_messages_chat_created').on(t.chat_id, t.created_at)]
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

export type SupportChatRow = InferSelectModel<typeof supportChats>;
export type SupportMessageRow = InferSelectModel<typeof supportMessages>;
