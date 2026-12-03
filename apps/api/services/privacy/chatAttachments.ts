/**
 * Files a person attached in chats — "Hochgeladene Dateien" in the
 * Datenschutz settings.
 *
 * Attachments of a trashed thread are not listed: they go and come back with
 * their thread (Papierkorb). Deleting one removes the row (file bytes,
 * extracted text, summary) and its search chunks in Qdrant; the chat's
 * messages carry no copy of the text, so answers already given stay, the
 * file does not.
 */
import { buildChatThreadSlug } from '@gruenerator/shared/utils';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { chatThreadAttachments, chatThreads } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { deleteAttachmentVectors } from '../../routes/chat/services/attachmentPersistenceService.js';
import { toIsoOrNull } from '../../utils/toIsoString.js';

import type { ChatAttachmentItem } from '@gruenerator/contracts';

export async function listChatAttachments(userId: string): Promise<ChatAttachmentItem[]> {
  const rows = await getDrizzleInstance()
    .select({
      id: chatThreadAttachments.id,
      name: chatThreadAttachments.name,
      mime_type: chatThreadAttachments.mime_type,
      size_bytes: chatThreadAttachments.size_bytes,
      created_at: chatThreadAttachments.created_at,
      thread_id: chatThreadAttachments.thread_id,
      thread_title: chatThreads.title,
      thread_slug_suffix: chatThreads.slug_suffix,
    })
    .from(chatThreadAttachments)
    .leftJoin(chatThreads, eq(chatThreads.id, chatThreadAttachments.thread_id))
    // No thread row (null or gone) keeps the file listed, a trashed thread hides it.
    .where(and(eq(chatThreadAttachments.user_id, userId), isNull(chatThreads.deleted_at)))
    .orderBy(desc(chatThreadAttachments.created_at));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    createdAt: toIsoOrNull(row.created_at),
    threadId: row.thread_id,
    threadTitle: row.thread_title,
    threadUrl:
      row.thread_id && row.thread_slug_suffix
        ? `/chat/${buildChatThreadSlug(row.thread_title, row.thread_slug_suffix)}`
        : null,
  }));
}

/** @returns false when the attachment does not exist or belongs to someone else. */
export async function deleteChatAttachment(userId: string, attachmentId: string): Promise<boolean> {
  const [row] = await getDrizzleInstance()
    .delete(chatThreadAttachments)
    .where(
      and(eq(chatThreadAttachments.id, attachmentId), eq(chatThreadAttachments.user_id, userId))
    )
    .returning({
      thread_id: chatThreadAttachments.thread_id,
      document_id: chatThreadAttachments.document_id,
    });
  if (!row) return false;
  if (row.document_id) {
    // Same cleanup as the thread purge. A Qdrant failure is reported inside
    // (reportBackgroundError) and leaves the chunks behind; the row delete stands.
    await deleteAttachmentVectors(row.thread_id ?? 'none', [
      { documentId: row.document_id, userId },
    ]);
  }
  return true;
}
