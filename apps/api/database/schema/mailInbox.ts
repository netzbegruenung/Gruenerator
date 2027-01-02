import { type MailInboxRejectReason, type MailInboxStatus } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { bigint, boolean, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// FKs, indexes and CHECKs: migrations/zz_20270104_mail_inbox.sql.
export const mailInboxAddresses = pgTable('mail_inbox_addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  local_part: text('local_part').notNull(),
  retired_at: timestamp('retired_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailInboxSenders = pgTable('mail_inbox_senders', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  email: text('email').notNull(),
  token_hash: text('token_hash'),
  token_expires_at: timestamp('token_expires_at', { withTimezone: true }),
  confirmed_at: timestamp('confirmed_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailInboxMessages = pgTable('mail_inbox_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  slug_suffix: text('slug_suffix').notNull(),
  message_key: text('message_key').notNull(),
  status: text('status').$type<MailInboxStatus>().notNull(),
  reject_reason: text('reject_reason').$type<MailInboxRejectReason>(),
  authentic: boolean('authentic').notNull().default(false),
  spam_suspect: boolean('spam_suspect').notNull().default(false),
  from_address: text('from_address').notNull(),
  to_address: text('to_address').notNull(),
  subject: text('subject'),
  sent_at: timestamp('sent_at', { withTimezone: true }),
  body_text: text('body_text').notNull().default(''),
  raw_file: text('raw_file'),
  received_at: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  deleted_at: timestamp('deleted_at', { withTimezone: true }),
});

export const mailInboxAttachments = pgTable('mail_inbox_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  message_id: uuid('message_id').notNull(),
  name: text('name').notNull(),
  mime_type: text('mime_type').notNull(),
  size_bytes: bigint('size_bytes', { mode: 'number' }).notNull(),
});

export type MailInboxMessageRow = InferSelectModel<typeof mailInboxMessages>;
