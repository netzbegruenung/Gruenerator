/**
 * Meetings: a recorded conversation with transcript, summary, decisions and
 * tasks (apps/api/services/meetings/). The server keeps the audio until the
 * owner has reviewed the meeting, at most seven days; only the owner can hear it.
 */
import { z } from 'zod';

import { protokollTypSchema } from './voice.js';

/** One board export writes at most this many cards. */
export const MEETING_TASKS_MAX = 100;
export const MEETING_DECISIONS_MAX = 100;
/** Longest stretch of a recording that can be played at once. */
export const MEETING_CLIP_MAX_SECONDS = 60;
export const MEETING_TITLE_MAX = 200;
export const MEETING_QUESTION_MAX = 4000;

export const meetingStatusSchema = z.enum(['transcribing', 'analyzing', 'ready', 'failed']);
export type MeetingStatus = z.infer<typeof meetingStatusSchema>;

export const meetingSourceSchema = z.enum(['mac', 'browser', 'upload']);
export type MeetingSource = z.infer<typeof meetingSourceSchema>;

export const meetingErrorStepSchema = z.enum(['transcription', 'analysis']);
export type MeetingErrorStep = z.infer<typeof meetingErrorStepSchema>;

/** What the evaluation is doing right now. */
export const meetingStepSchema = z.enum(['transcript', 'voices', 'content']);
export type MeetingStep = z.infer<typeof meetingStepSchema>;

/** One voice of one recording. Never matched with voices of other meetings. */
export const meetingVoiceSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  /** The owner said this is them. Only the owner sees it. */
  isMe: z.boolean(),
});
export type MeetingVoice = z.infer<typeof meetingVoiceSchema>;

/** „Miriam“, or „Stimme 4“ for the fourth voice as long as nobody named it. */
export function voiceLabel(voices: readonly MeetingVoice[], id: string): string {
  const index = voices.findIndex((voice) => voice.id === id);
  return voices[index]?.name ?? `Stimme ${index + 1}`;
}

export const meetingSegmentSchema = z.object({
  start: z.number(),
  end: z.number(),
  /** Id of the voice. */
  voice: z.string(),
  /** Its label when this was read. */
  speaker: z.string(),
  text: z.string(),
});
export type MeetingSegment = z.infer<typeof meetingSegmentSchema>;

export const meetingDecisionSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** Second in the recording; null for an entry somebody added. */
  at: z.number().nullable(),
});
export type MeetingDecision = z.infer<typeof meetingDecisionSchema>;

export const meetingTaskSchema = meetingDecisionSchema.extend({
  voice: z.string().nullable(),
  /** The label of `voice`, or somebody who was only talked about. */
  person: z.string().nullable(),
  /** The evaluation was not sure about the person and nobody confirmed it. */
  unsure: z.boolean(),
});
export type MeetingTask = z.infer<typeof meetingTaskSchema>;

export const meetingAnalysisSchema = z.object({
  summary: z.string(),
  topics: z.array(z.string()),
  decisions: z.array(meetingDecisionSchema),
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
  /** null unless the evaluation is running. */
  step: meetingStepSchema.nullable(),
  isReviewed: z.boolean(),
  /** Whether this person can still play it, and a failed evaluation can run again. */
  hasAudio: z.boolean(),
});
export type MeetingListItem = z.infer<typeof meetingListItemSchema>;

export const meetingSchema = meetingListItemSchema.extend({
  /** In order of speaking. */
  voices: z.array(meetingVoiceSchema),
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
  /**
   * „Alle Anwesenden wissen von der Aufnahme und der Auswertung durch KI, auch im Chat und in
   * verbundenen Programmen, und sind einverstanden.“
   */
  consent: z.literal(true),
});
export type CreateMeetingBody = z.infer<typeof createMeetingBodySchema>;

const reviewText = z.string().trim().max(2000);

/** One change while reviewing. An entry without text is removed, a new id adds one. */
export const meetingReviewChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('summary'), text: z.string().trim().min(1).max(10_000) }),
  z.object({
    kind: z.literal('voice'),
    voice: z.string(),
    name: z.string().trim().max(80).nullable(),
    isMe: z.boolean(),
  }),
  z.object({ kind: z.literal('decision'), id: z.guid(), text: reviewText }),
  z.object({
    kind: z.literal('task'),
    id: z.guid(),
    text: reviewText,
    voice: z.string().nullable(),
    /** Only read without a voice. */
    person: z.string().trim().max(80).nullable(),
    unsure: z.boolean(),
  }),
]);
export type MeetingReviewChange = z.infer<typeof meetingReviewChangeSchema>;

export const meetingReviewStateSchema = z.object({
  voices: z.array(meetingVoiceSchema),
  analysis: meetingAnalysisSchema,
});
export type MeetingReviewState = z.infer<typeof meetingReviewStateSchema>;

/** The stretch to play, in seconds. */
export const meetingClipQuerySchema = z
  .object({ from: z.coerce.number().min(0), to: z.coerce.number() })
  .refine(({ from, to }) => to > from && to - from <= MEETING_CLIP_MAX_SECONDS);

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
