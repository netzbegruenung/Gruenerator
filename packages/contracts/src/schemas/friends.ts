/**
 * Zod schemas for "Grünerator Friends": specialised, persistent chats that also
 * write on their own. A friend is an ordinary chat thread bound to a friend id
 * (`chat_threads.friend_id`); these schemas describe the friends list, the
 * thread lookup and the activity log of the proactive runs.
 */
import { z } from 'zod';

/** F0: stored in `chat_threads.friend_id` and `friend_runs.friend_id`. Additive only. */
export const friendIdSchema = z.enum(['social']);
export type FriendId = z.infer<typeof friendIdSchema>;

/** What a proactive run decided. `failed` = the run broke, nothing was posted. */
export const friendRunOutcomeSchema = z.enum(['posted', 'silent', 'failed']);
export type FriendRunOutcome = z.infer<typeof friendRunOutcomeSchema>;

export const friendParamsSchema = z.object({ friendId: friendIdSchema });

/**
 * `tool_results.intent` of a message a friend wrote on its own. Read by the chat
 * client to offer 👍/👎 on exactly these messages.
 */
export const FRIEND_PROACTIVE_INTENT = 'friend_proactive';

/** F0: stored in `friend_runs.feedback`. */
export const friendFeedbackSchema = z.enum(['positive', 'negative']);
export type FriendFeedback = z.infer<typeof friendFeedbackSchema>;

/** F0: stored in `friend_prefs.paused_reason`. `failures` = paused after repeated failed runs. */
export const friendPausedReasonSchema = z.enum(['user', 'failures']);
export type FriendPausedReason = z.infer<typeof friendPausedReasonSchema>;

export const friendSummarySchema = z.object({
  id: friendIdSchema,
  threadId: z.string().nullable(),
  slugSuffix: z.string().nullable(),
  threadTitle: z.string().nullable(),
  /** The last message in the thread came from the friend and was written after the person's last one. */
  unread: z.boolean(),
  lastMessageAt: z.string().nullable(),
  /** Whether the friend writes on its own. Optional for older servers. */
  proactive: z.boolean().optional(),
  pausedReason: friendPausedReasonSchema.nullable().optional(),
});
export type FriendSummary = z.infer<typeof friendSummarySchema>;

export const friendsListResponseSchema = z.object({ friends: z.array(friendSummarySchema) });
export type FriendsListResponse = z.infer<typeof friendsListResponseSchema>;

export const friendThreadResponseSchema = z.object({
  threadId: z.string(),
  slugSuffix: z.string(),
  threadTitle: z.string(),
});
export type FriendThreadResponse = z.infer<typeof friendThreadResponseSchema>;

export const friendActivityEntrySchema = z.object({
  day: z.string(),
  outcome: friendRunOutcomeSchema,
  reason: z.string().nullable(),
  refs: z.array(z.string()),
  at: z.string(),
  feedback: friendFeedbackSchema.nullable().optional(),
});
export type FriendActivityEntry = z.infer<typeof friendActivityEntrySchema>;

export const friendActivityResponseSchema = z.object({
  entries: z.array(friendActivityEntrySchema),
});
export type FriendActivityResponse = z.infer<typeof friendActivityResponseSchema>;

/** `force` runs again even if today's run already happened. */
export const friendRunBodySchema = z.object({ force: z.boolean().optional() });

export const friendRunResponseSchema = z.object({
  outcome: friendRunOutcomeSchema,
  reason: z.string().nullable(),
});
export type FriendRunResponse = z.infer<typeof friendRunResponseSchema>;

export const friendSettingsBodySchema = z.object({ proactive: z.boolean() });
export const friendSettingsResponseSchema = z.object({
  proactive: z.boolean(),
  pausedReason: friendPausedReasonSchema.nullable(),
});
export type FriendSettingsResponse = z.infer<typeof friendSettingsResponseSchema>;

/** 👍/👎 on a message the friend wrote on its own; `null` takes the rating back. */
export const friendFeedbackBodySchema = z.object({
  messageId: z.string().uuid(),
  value: friendFeedbackSchema.nullable(),
});
export const friendFeedbackResponseSchema = z.object({ ok: z.literal(true) });

export const friendErrorResponseSchema = z.object({ message: z.string() });
