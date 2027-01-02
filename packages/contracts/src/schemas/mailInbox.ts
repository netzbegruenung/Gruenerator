/**
 * Mail-Eingang: mails a person forwards to their own address, to be read in the
 * Grünerator. A mail is plain text here; HTML and raw headers never leave the
 * server.
 */
import { z } from 'zod';

export const mailInboxRejectReasonSchema = z.enum([
  'sender_unconfirmed',
  'not_authentic',
  'too_large',
  'quota',
  'processing_failed',
]);
export type MailInboxRejectReason = z.infer<typeof mailInboxRejectReasonSchema>;

export const mailInboxStatusSchema = z.enum(['accepted', 'rejected']);
export type MailInboxStatus = z.infer<typeof mailInboxStatusSchema>;

export const mailInboxAttachmentSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
});
export type MailInboxAttachment = z.infer<typeof mailInboxAttachmentSchema>;

export const mailInboxMessageSummarySchema = z.object({
  id: z.string().uuid(),
  slugSuffix: z.string(),
  status: mailInboxStatusSchema,
  rejectReason: mailInboxRejectReasonSchema.nullable(),
  from: z.string(),
  subject: z.string().nullable(),
  receivedAt: z.string(),
  attachmentCount: z.number().int(),
  spamSuspect: z.boolean(),
  canConfirmSender: z.boolean(),
});
export type MailInboxMessageSummary = z.infer<typeof mailInboxMessageSummarySchema>;

export const mailInboxMessageSchema = mailInboxMessageSummarySchema.extend({
  to: z.string(),
  sentAt: z.string().nullable(),
  text: z.string(),
  attachments: z.array(mailInboxAttachmentSchema),
});
export type MailInboxMessage = z.infer<typeof mailInboxMessageSchema>;

export const mailInboxSenderSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  confirmed: z.boolean(),
});
export type MailInboxSender = z.infer<typeof mailInboxSenderSchema>;

export const mailInboxOverviewSchema = z.object({
  address: z.string().email(),
  senders: z.array(mailInboxSenderSchema),
});
export type MailInboxOverview = z.infer<typeof mailInboxOverviewSchema>;

export const mailInboxAddressSchema = mailInboxOverviewSchema.pick({ address: true });

export const mailInboxMessagesSchema = z.object({
  messages: z.array(mailInboxMessageSummarySchema),
  /** Pass as `before` for the next page; null on the last one. */
  nextBefore: z.string().nullable(),
});
export type MailInboxMessages = z.infer<typeof mailInboxMessagesSchema>;

export const mailInboxAddSenderBodySchema = z.object({ email: z.string().email() });
export const mailInboxConfirmSenderBodySchema = z.object({ token: z.string().min(1).max(200) });

export const mailInboxSenderConflictSchema = z.object({
  code: z.enum(['SENDER_TAKEN', 'SENDER_LIMIT']),
});
export type MailInboxSenderConflict = z.infer<typeof mailInboxSenderConflictSchema>;

export const mailInboxErrorSchema = z.object({ error: z.string() });
