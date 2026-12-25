import {
  type MeetingAnalysis,
  type MeetingErrorStep,
  type MeetingSegment,
  type MeetingSource,
  type MeetingStatus,
  type MeetingVoice,
} from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// Indexes and CHECKs: migrations/zz_20261224b_meetings.sql, zz_20261224c_meeting_review.sql.
export const meetings = pgTable('meetings', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  slug_suffix: varchar('slug_suffix', { length: 12 }).notNull(),
  recording_id: text('recording_id').notNull(),
  title: text('title').notNull(),
  title_is_custom: boolean('title_is_custom').notNull().default(false),
  source: text('source').$type<MeetingSource>().notNull(),
  started_at: timestamp('started_at', { withTimezone: true }).notNull(),
  duration_seconds: integer('duration_seconds'),
  consent_at: timestamp('consent_at', { withTimezone: true }).notNull(),
  status: text('status').$type<MeetingStatus>().notNull().default('transcribing'),
  error_step: text('error_step').$type<MeetingErrorStep>(),
  error: text('error'),
  /** Until the upload has become the meeting's own audio (meetingAudio.ts). */
  upload_id: text('upload_id'),
  /** When its own audio goes at the latest; null: there is none. */
  audio_until: timestamp('audio_until', { withTimezone: true }),
  claim_at: timestamp('claim_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  voices: jsonb('voices').$type<MeetingVoice[]>(),
  voices_named: boolean('voices_named').notNull().default(false),
  transcript: jsonb('transcript').$type<MeetingSegment[]>(),
  transcript_text: text('transcript_text'),
  analysis: jsonb('analysis').$type<MeetingAnalysis>(),
  reviewed_at: timestamp('reviewed_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deleted_at: timestamp('deleted_at', { withTimezone: true }),
});

export const meetingChatMessages = pgTable('meeting_chat_messages', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  meeting_id: uuid('meeting_id').notNull(),
  user_id: uuid('user_id').notNull(),
  role: text('role').$type<'user' | 'assistant'>().notNull(),
  content: text('content').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type MeetingRow = InferSelectModel<typeof meetings>;
