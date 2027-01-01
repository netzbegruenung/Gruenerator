import { z } from 'zod';

// ── AT Protocol: app.bsky.feed.getAuthorFeed ──────────────────────────────────
// https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed

export const bskyAuthorSchema = z.object({
  handle: z.string(),
  displayName: z.string().optional(),
});

export const bskyRecordSchema = z.object({
  text: z.string(),
  createdAt: z.string(),
});

export const bskyPostSchema = z.object({
  uri: z.string(),
  author: bskyAuthorSchema,
  record: bskyRecordSchema,
  likeCount: z.number().optional(),
  repostCount: z.number().optional(),
});

export type BskyPost = z.infer<typeof bskyPostSchema>;

export const bskyFeedItemSchema = z.object({
  post: bskyPostSchema,
});

export const bskyAuthorFeedResponseSchema = z.object({
  feed: z.array(bskyFeedItemSchema).optional(),
});
