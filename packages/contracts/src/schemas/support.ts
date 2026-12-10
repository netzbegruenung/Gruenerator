/**
 * Support: threads between a person and the instance admins, one per problem,
 * each open or resolved. Person side under `/api/support`, admin side under
 * `/api/auth/admin/support`. Mirrors apps/api/services/support/supportService.ts.
 */
import { z } from 'zod';

import { feedbackPageContextSchema } from './feedback.js';

export const supportSenderRoleSchema = z.enum(['user', 'admin']);
export type SupportSenderRole = z.infer<typeof supportSenderRoleSchema>;

export const supportThreadStatusSchema = z.enum(['open', 'resolved']);
export type SupportThreadStatus = z.infer<typeof supportThreadStatusSchema>;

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

export const supportStatusBodySchema = z.object({ status: supportThreadStatusSchema });

export const supportThreadSummarySchema = z.object({
  id: z.string(),
  /** Start of the first message. */
  title: z.string(),
  status: supportThreadStatusSchema,
  lastMessageAt: z.string().nullable(),
  preview: z.string().nullable(),
  /** The other side wrote since this side last opened the thread. */
  unread: z.boolean(),
});
export type SupportThreadSummary = z.infer<typeof supportThreadSummarySchema>;

export const supportThreadListResponseSchema = z.object({
  threads: z.array(supportThreadSummarySchema),
});

export const supportThreadResponseSchema = z.object({
  thread: supportThreadSummarySchema,
  messages: z.array(supportMessageSchema),
});
export type SupportThreadResponse = z.infer<typeof supportThreadResponseSchema>;

export const supportCreateResponseSchema = z.object({
  thread: supportThreadSummarySchema,
  message: supportMessageSchema,
});

export const supportSendResponseSchema = z.object({
  message: supportMessageSchema,
});

export const supportStatusResponseSchema = z.object({
  thread: supportThreadSummarySchema,
});

export const supportUnreadResponseSchema = z.object({
  /** Admin replies the person has not seen yet, over all threads. */
  unread: z.number().int(),
});

export const supportAttachmentResponseSchema = z.object({
  dataUrl: z.string(),
});

export const supportIdParamsSchema = z.object({ id: z.string().uuid() });

/** `area: <x>` labels in the GitHub repo an issue drafted from a support thread may carry. */
export const SUPPORT_ISSUE_AREAS = [
  'chat',
  'notebooks',
  'canvas',
  'mobile',
  'video',
  'projects',
  'web',
  'ai-providers',
  'content-sync',
  'connectors',
  'marketplace',
  'notifications',
  'sites',
  'infra',
  'legal',
] as const;
export const supportIssueAreaSchema = z.enum(SUPPORT_ISSUE_AREAS);
export type SupportIssueArea = z.infer<typeof supportIssueAreaSchema>;

export const supportIssueKindSchema = z.enum(['bug', 'feature', 'question', 'no_issue']);
export type SupportIssueKind = z.infer<typeof supportIssueKindSchema>;

export const supportIssueDraftSchema = z
  .object({
    kind: supportIssueKindSchema,
    /** May be empty for `no_issue`; the admin fills it in before creating. */
    title: z.string().max(200),
    body: z.string().max(20000),
    area: supportIssueAreaSchema,
    /** Why no issue is needed; set when `kind` is `no_issue`. */
    reason: z.string().nullable(),
  })
  .superRefine((draft, ctx) => {
    if (draft.kind === 'no_issue') return;
    for (const key of ['title', 'body'] as const) {
      if (draft[key].trim() === '') {
        ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required` });
      }
    }
  });
export type SupportIssueDraft = z.infer<typeof supportIssueDraftSchema>;

export const supportIssueCreateBodySchema = z.object({
  kind: supportIssueKindSchema,
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20000),
  area: supportIssueAreaSchema,
});
export type SupportIssueCreateBody = z.infer<typeof supportIssueCreateBodySchema>;

export const supportGithubIssueSchema = z.object({
  number: z.number().int(),
  url: z.string().url(),
});
export type SupportGithubIssue = z.infer<typeof supportGithubIssueSchema>;

export const adminSupportThreadSummarySchema = supportThreadSummarySchema.extend({
  userId: z.string(),
  userName: z.string().nullable(),
  userEmail: z.string().nullable(),
  /** Open, and the newest message is the person's: nobody has answered yet. */
  unanswered: z.boolean(),
  /** GitHub issue created from this thread, if any. */
  githubIssue: supportGithubIssueSchema.nullable(),
});
export type AdminSupportThreadSummary = z.infer<typeof adminSupportThreadSummarySchema>;

export const adminSupportListQuerySchema = z.object({
  status: supportThreadStatusSchema.default('open'),
});

export const adminSupportThreadListResponseSchema = z.object({
  threads: z.array(adminSupportThreadSummarySchema),
});

export const adminSupportThreadResponseSchema = z.object({
  thread: adminSupportThreadSummarySchema,
  messages: z.array(supportMessageSchema),
  /** A GitHub token is configured, so drafts can become issues. */
  issueToolEnabled: z.boolean(),
});
export type AdminSupportThreadResponse = z.infer<typeof adminSupportThreadResponseSchema>;

export const adminSupportStatusResponseSchema = z.object({
  thread: adminSupportThreadSummarySchema,
});

export const adminSupportReplyBodySchema = z.object({
  message: z.string().trim().min(1).max(5000),
});

export const adminSupportStatsResponseSchema = z.object({
  unanswered: z.number().int(),
});
