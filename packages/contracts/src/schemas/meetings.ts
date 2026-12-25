/**
 * Meetings: a recorded conversation with transcript, summary, decisions and
 * tasks (apps/api/services/meetings/). The audio is never stored; the device
 * that recorded it keeps a copy until the transcript exists.
 */
import { z } from 'zod';

import { MAX_PROTOKOLL_NOTES_CHARS, protokollTypSchema } from './voice.js';

/** One board export writes at most this many cards. */
export const MEETING_TASKS_MAX = 100;
export const MEETING_TITLE_MAX = 200;
export const MEETING_QUESTION_MAX = 4000;

export const meetingStatusSchema = z.enum(['transcribing', 'analyzing', 'ready', 'failed']);
export type MeetingStatus = z.infer<typeof meetingStatusSchema>;

export const meetingSourceSchema = z.enum(['mac', 'browser', 'upload']);
export type MeetingSource = z.infer<typeof meetingSourceSchema>;

export const meetingErrorStepSchema = z.enum(['transcription', 'analysis']);
export type MeetingErrorStep = z.infer<typeof meetingErrorStepSchema>;

export const meetingSegmentSchema = z.object({
  start: z.number(),
  end: z.number(),
  speaker: z.string(),
  text: z.string(),
});
export type MeetingSegment = z.infer<typeof meetingSegmentSchema>;

export const meetingTaskSchema = z.object({ text: z.string(), person: z.string().nullable() });
export type MeetingTask = z.infer<typeof meetingTaskSchema>;

export const meetingAnalysisSchema = z.object({
  summary: z.string(),
  topics: z.array(z.string()),
  decisions: z.array(z.object({ text: z.string() })),
  tasks: z.array(meetingTaskSchema).max(MEETING_TASKS_MAX),
});
export type MeetingAnalysis = z.infer<typeof meetingAnalysisSchema>;

export const meetingListItemSchema = z.object({
  id: z.string(),
  slugSuffix: z.string(),
  title: z.string(),
  /** Start of the summary; null until there is one. */
  preview: z.string().nullable(),
  startedAt: z.string(),
  durationSeconds: z.number().nullable(),
  status: meetingStatusSchema,
  errorStep: meetingErrorStepSchema.nullable(),
  error: z.string().nullable(),
  isOwner: z.boolean(),
  /** Finds the copy on the recording device. Only for the owner. */
  recordingId: z.string().nullable(),
  source: meetingSourceSchema,
});
export type MeetingListItem = z.infer<typeof meetingListItemSchema>;

export const meetingSchema = meetingListItemSchema.extend({
  participants: z.array(z.string()),
  transcript: z.array(meetingSegmentSchema),
  analysis: meetingAnalysisSchema,
  /** The newest export to a board this person can still open. */
  lastExport: z.object({ boardId: z.string(), boardTitle: z.string() }).nullable(),
});
export type Meeting = z.infer<typeof meetingSchema>;

export const createMeetingBodySchema = z.object({
  recordingId: z.string().min(1).max(64),
  uploadId: z.string().min(1).max(200),
  source: meetingSourceSchema,
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().min(0).nullable(),
  /** Private to the person who recorded; only their own minutes use them. */
  notes: z.string().max(MAX_PROTOKOLL_NOTES_CHARS).nullable(),
  /** „Alle Anwesenden wissen von der Aufnahme und sind einverstanden.“ */
  consent: z.literal(true),
});
export type CreateMeetingBody = z.infer<typeof createMeetingBodySchema>;

export const meetingShareKindSchema = z.enum(['person', 'project']);
export type MeetingShareKind = z.infer<typeof meetingShareKindSchema>;

const meetingPersonSchema = z.object({ userId: z.string(), displayName: z.string() });
const meetingProjectSchema = z.object({ groupId: z.string(), name: z.string() });

export const meetingSharesSchema = z.object({
  people: z.array(meetingPersonSchema),
  projects: z.array(meetingProjectSchema),
  candidates: z.object({
    people: z.array(meetingPersonSchema),
    projects: z.array(meetingProjectSchema),
  }),
});
export type MeetingShares = z.infer<typeof meetingSharesSchema>;

export const exportMeetingBodySchema = z.object({
  /** Same id = same export: a repeated request writes nothing twice. */
  exportId: z.guid(),
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('board'), boardId: z.guid() }),
    z.object({ kind: z.literal('new') }),
  ]),
  /** The person has seen that these tasks were exported before. */
  confirmed: z.boolean(),
});
export type ExportMeetingBody = z.infer<typeof exportMeetingBodySchema>;

export const meetingProtokollBodySchema = z.object({ protokollTyp: protokollTypSchema });

export const meetingChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
});
export type MeetingChatMessage = z.infer<typeof meetingChatMessageSchema>;

/**
 * Body of the chat stream. The shared chat runtime sends the whole
 * conversation; the server reads only the last message and takes earlier turns
 * from its own history.
 */
export const meetingChatBodySchema = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.string() })).min(1),
});

export const meetingErrorSchema = z.object({ error: z.string() });
