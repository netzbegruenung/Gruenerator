/**
 * Zod schemas for the old daily briefing ("Tagesbriefing"): one chat thread per
 * day. Groala writes the briefing now (`/api/friends/visit`); these stay for
 * shipped apps and old briefing threads: the trigger endpoint, the read marker,
 * and the field the thread list carries.
 */
import { z } from 'zod';

/**
 * What `POST /api/briefing/today` did. The server only answers `disabled` or,
 * before the earliest briefing hour, `pending`.
 * - `created`: today's thread was just written.
 * - `exists`: today's briefing was already handled (thread or deliberate skip).
 * - `pending`: another tab/device/worker is building it right now.
 * - `skipped`: nothing worth saying today — no thread was written.
 * - `disabled`: switched off in the settings or no AI consent.
 */
export const briefingStatusSchema = z.enum(['created', 'exists', 'pending', 'skipped', 'disabled']);
export type BriefingStatus = z.infer<typeof briefingStatusSchema>;

export const briefingTodayResponseSchema = z.object({
  status: briefingStatusSchema,
  threadId: z.string().nullable(),
  slugSuffix: z.string().nullable(),
});
export type BriefingTodayResponse = z.infer<typeof briefingTodayResponseSchema>;

export const briefingOpenedParamsSchema = z.object({ threadId: z.string().uuid() });

export const briefingOkResponseSchema = z.object({ success: z.literal(true) });

export const briefingErrorResponseSchema = z.object({ message: z.string() });

/**
 * Carried by a thread-list entry that is a briefing thread. Optional on the
 * thread schema (F0): older servers do not send it.
 */
export const threadBriefingSchema = z.object({
  day: z.string(),
  unread: z.boolean(),
});
export type ThreadBriefing = z.infer<typeof threadBriefingSchema>;
