/**
 * Support-Chat: one conversation per person with the instance admins.
 * Person side under `/api/support`, admin side under `/api/auth/admin/support`.
 * Mirrors apps/api/services/support/supportService.ts.
 */
import { z } from 'zod';

import { feedbackPageContextSchema } from './feedback.js';

export const supportSenderRoleSchema = z.enum(['user', 'admin']);
export type SupportSenderRole = z.infer<typeof supportSenderRoleSchema>;

export const supportErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

export const supportMessageSchema = z.object({
  id: z.string(),
  role: supportSenderRoleSchema,
  body: z.string(),
  createdAt: z.string(),
  /** Only on the admin side, and only for admin messages; the person sees „Grünerator-Support". */
  senderName: z.string().nullable(),
  /** Page the person wrote from; only on the admin side. */
  pageContext: feedbackPageContextSchema.nullable(),
  /** Screenshot of a person's message, loaded via the attachment endpoint. */
  attachmentId: z.string().nullable(),
});
export type SupportMessage = z.infer<typeof supportMessageSchema>;

export const supportSendBodySchema = z.object({
  message: z.string().trim().min(1).max(5000),
  pageContext: feedbackPageContextSchema.nullish(),
  // Base64 JPEG data URL, same bound as the former feedback widget.
  screenshot: z.string().max(12_000_000).nullish(),
});
export type SupportSendBody = z.infer<typeof supportSendBodySchema>;

export const supportMessagesResponseSchema = z.object({
  messages: z.array(supportMessageSchema),
});
export type SupportMessagesResponse = z.infer<typeof supportMessagesResponseSchema>;

export const supportSendResponseSchema = z.object({
  message: supportMessageSchema,
});

export const supportUnreadResponseSchema = z.object({
  /** Admin replies the person has not seen yet. */
  unread: z.number().int(),
});

export const supportAttachmentResponseSchema = z.object({
  dataUrl: z.string(),
});

export const supportIdParamsSchema = z.object({ id: z.string().uuid() });

export const adminSupportChatSummarySchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string().nullable(),
  userEmail: z.string().nullable(),
  lastMessageAt: z.string().nullable(),
  preview: z.string().nullable(),
  /** The newest message is the person's: nobody has answered yet. */
  unanswered: z.boolean(),
  /** The person wrote since an admin last opened the chat. */
  unread: z.boolean(),
});
export type AdminSupportChatSummary = z.infer<typeof adminSupportChatSummarySchema>;

export const adminSupportChatListResponseSchema = z.object({
  chats: z.array(adminSupportChatSummarySchema),
});

export const adminSupportChatResponseSchema = z.object({
  chat: adminSupportChatSummarySchema,
  messages: z.array(supportMessageSchema),
});
export type AdminSupportChatResponse = z.infer<typeof adminSupportChatResponseSchema>;

export const adminSupportReplyBodySchema = z.object({
  message: z.string().trim().min(1).max(5000),
});

export const adminSupportStatsResponseSchema = z.object({
  unanswered: z.number().int(),
});
