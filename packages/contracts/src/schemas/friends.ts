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

export const friendSummarySchema = z.object({
  id: friendIdSchema,
  threadId: z.string().nullable(),
  slugSuffix: z.string().nullable(),
  threadTitle: z.string().nullable(),
  /** The last message in the thread came from the friend and was written after the person's last one. */
  unread: z.boolean(),
  lastMessageAt: z.string().nullable(),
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

export const friendErrorResponseSchema = z.object({ message: z.string() });
