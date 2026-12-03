/**
 * Schemas for the "Deine Daten" group of the Datenschutz settings tab
 * (`/api/privacy/*`): what the person shares, what they uploaded into chats,
 * and the download of their own data.
 */
import { z } from 'zod';

/**
 * Every content kind that can be reachable by someone other than the owner
 * through a link or the Marktplatz. Project shares (`groups`) are a different
 * audience and not listed here.
 *
 * `transfer` is a Datei-Transfer from the Mediathek. Ordinary Mediathek items
 * are reachable through their unguessable token for as long as they exist;
 * they have no "shared" state, so they are not listed.
 */
export const sharedContentKindSchema = z.enum([
  'chat_thread',
  'document',
  'explainable',
  'notebook',
  'transfer',
  'site',
  'agent',
  'recipe',
  'template',
]);
export type SharedContentKind = z.infer<typeof sharedContentKindSchema>;

/**
 * Who can open the item: everyone with the link, every signed-in person with
 * the link, or listed publicly (Marktplatz, published site, public document).
 */
export const sharedContentAudienceSchema = z.enum(['link', 'angemeldete', 'oeffentlich']);
export type SharedContentAudience = z.infer<typeof sharedContentAudienceSchema>;

export const sharedContentItemSchema = z.object({
  kind: sharedContentKindSchema,
  /** Row id (notebook collection id, share token for transfers). */
  id: z.string(),
  /**
   * The key the kind's own share route takes: agent identifier, recipe
   * mention, transfer share token; the row id everywhere else.
   */
  ref: z.string(),
  title: z.string(),
  /** Last change of the item; no kind records when the share was switched on. */
  changedAt: z.string().nullable(),
  audience: sharedContentAudienceSchema,
  /** App-relative path to open the item, null where there is none. */
  url: z.string().nullable(),
});
export type SharedContentItem = z.infer<typeof sharedContentItemSchema>;

export const sharedContentListResponseSchema = z.object({
  items: z.array(sharedContentItemSchema),
  /**
   * Kinds whose source could not be read. A failed source must not look like
   * "nothing shared" — the client says which part is missing.
   */
  unavailable: z.array(sharedContentKindSchema),
});
export type SharedContentListResponse = z.infer<typeof sharedContentListResponseSchema>;

export const chatAttachmentItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  createdAt: z.string().nullable(),
  threadId: z.string().nullable(),
  threadTitle: z.string().nullable(),
  /** App-relative path of the chat the file was attached in. */
  threadUrl: z.string().nullable(),
});
export type ChatAttachmentItem = z.infer<typeof chatAttachmentItemSchema>;

export const chatAttachmentListResponseSchema = z.object({
  attachments: z.array(chatAttachmentItemSchema),
});
export type ChatAttachmentListResponse = z.infer<typeof chatAttachmentListResponseSchema>;

export const privacyOkResponseSchema = z.object({ success: z.literal(true) });

export const privacyErrorResponseSchema = z.object({ message: z.string() });
