/**
 * Support-Chat: one conversation per person with the instance admins.
 *
 * The chat row is created with the person's first message (`user_id` is
 * unique). "Unbeantwortet" is `last_sender_role = 'user'`. Read state is one
 * timestamp per side; all admins share one, because the inbox is shared.
 *
 * Notifications bundle per burst: the other side is notified (bell + email)
 * only for the first message it has not read yet, so five quick messages are
 * one email, not five. Bell entries carry `group_key = support:<chatId>` and
 * are marked read when the chat is opened.
 */
import {
  type AdminSupportChatResponse,
  type AdminSupportChatSummary,
  type FeedbackPageContext,
  type SupportMessage,
  type SupportSendBody,
  type SupportSenderRole,
} from '@gruenerator/contracts';
import { and, asc, eq, gt, sql } from 'drizzle-orm';

import { profiles } from '../../database/schema/core.js';
import {
  type SupportChatRow,
  supportAttachments,
  supportChats,
  supportMessages,
} from '../../database/schema/support.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { listInstanceAdminIds } from '../../utils/adminAuthz.js';
import { decodeDataUrl } from '../../utils/dataUrl.js';
import { createLogger } from '../../utils/logger.js';
import {
  createNotification,
  createNotificationsForUsers,
  markGroupAsRead,
} from '../notifications/NotificationService.js';

const log = createLogger('supportService');

/** What the person sees as sender of every admin reply. */
export const SUPPORT_SENDER_LABEL = 'Grünerator-Support';
const SCREENSHOT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SCREENSHOT_MAX_BYTES = 8 * 1024 * 1024;
const PREVIEW_CHARS = 140;
const LIST_LIMIT = 300;

export const supportGroupKey = (chatId: string): string => `support:${chatId}`;

interface MessageRowWithAttachment {
  id: string;
  sender_role: SupportSenderRole;
  body: string;
  created_at: Date;
  page_context: FeedbackPageContext | null;
  sender_name: string | null;
  attachment_id: string | null;
}

function toMessage(row: MessageRowWithAttachment, view: 'user' | 'admin'): SupportMessage {
  return {
    id: row.id,
    role: row.sender_role,
    body: row.body,
    createdAt: row.created_at.toISOString(),
    senderName: view === 'admin' && row.sender_role === 'admin' ? row.sender_name : null,
    pageContext: view === 'admin' ? row.page_context : null,
    attachmentId: row.attachment_id,
  };
}

async function loadMessages(chatId: string, view: 'user' | 'admin'): Promise<SupportMessage[]> {
  const db = getDrizzleInstance();
  const rows = await db
    .select({
      id: supportMessages.id,
      sender_role: supportMessages.sender_role,
      body: supportMessages.body,
      created_at: supportMessages.created_at,
      page_context: supportMessages.page_context,
      sender_name: profiles.display_name,
      attachment_id: sql<string | null>`(
        SELECT a.id FROM support_attachments a WHERE a.message_id = ${supportMessages.id} LIMIT 1
      )`,
    })
    .from(supportMessages)
    .leftJoin(profiles, eq(profiles.id, supportMessages.sender_id))
    .where(eq(supportMessages.chat_id, chatId))
    .orderBy(asc(supportMessages.created_at));
  return rows.map((row) => toMessage(row, view));
}

async function chatOfUser(userId: string): Promise<SupportChatRow | null> {
  const db = getDrizzleInstance();
  const [chat] = await db.select().from(supportChats).where(eq(supportChats.user_id, userId));
  return chat ?? null;
}

/**
 * True when the recipient side has already read everything before this
 * message — i.e. this message opens a new unread burst for them.
 */
function opensUnreadBurst(
  before: SupportChatRow,
  sender: SupportSenderRole,
  recipientReadAt: Date | null
): boolean {
  if (!before.last_message_at || before.last_sender_role !== sender) return true;
  return recipientReadAt !== null && recipientReadAt >= before.last_message_at;
}

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > PREVIEW_CHARS ? `${flat.slice(0, PREVIEW_CHARS - 1)}…` : flat;
}

// ── Person side ─────────────────────────────────────────────────────────────

/** The person's own chat; opening it marks every admin reply as read. */
export async function readOwnChat(userId: string): Promise<SupportMessage[]> {
  const chat = await chatOfUser(userId);
  if (!chat) return [];
  const db = getDrizzleInstance();
  await db
    .update(supportChats)
    .set({ user_last_read_at: sql`now()` })
    .where(eq(supportChats.id, chat.id));
  await markGroupAsRead(supportGroupKey(chat.id), userId);
  return loadMessages(chat.id, 'user');
}

export async function countUnreadReplies(userId: string): Promise<number> {
  const chat = await chatOfUser(userId);
  if (!chat) return 0;
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(supportMessages)
    .where(
      and(
        eq(supportMessages.chat_id, chat.id),
        eq(supportMessages.sender_role, 'admin'),
        chat.user_last_read_at ? gt(supportMessages.created_at, chat.user_last_read_at) : undefined
      )
    );
  return row?.n ?? 0;
}

export async function sendUserMessage(
  user: { id: string; name: string | null },
  body: SupportSendBody
): Promise<SupportMessage> {
  const db = getDrizzleInstance();

  let screenshot: { mime: string; data: Buffer } | null = null;
  if (body.screenshot) {
    const decoded = decodeDataUrl(body.screenshot, {
      expectedType: 'image',
      maxBytes: SCREENSHOT_MAX_BYTES,
    });
    if (decoded && SCREENSHOT_TYPES.has(decoded.mediaType)) {
      screenshot = { mime: decoded.mediaType, data: decoded.buffer };
    } else {
      log.warn('[support] ignoring malformed screenshot', { userId: user.id });
    }
  }

  const { before, chatId, message } = await db.transaction(async (tx) => {
    await tx.insert(supportChats).values({ user_id: user.id }).onConflictDoNothing();
    // Row lock: two quick sends must not both see the same "before" state.
    const [chat] = await tx
      .select()
      .from(supportChats)
      .where(eq(supportChats.user_id, user.id))
      .for('update');
    const [inserted] = await tx
      .insert(supportMessages)
      .values({
        chat_id: chat.id,
        sender_id: user.id,
        sender_role: 'user',
        body: body.message,
        page_context: body.pageContext ?? null,
      })
      .returning();
    let attachmentId: string | null = null;
    if (screenshot) {
      const [att] = await tx
        .insert(supportAttachments)
        .values({ message_id: inserted.id, mime: screenshot.mime, data: screenshot.data })
        .returning({ id: supportAttachments.id });
      attachmentId = att.id;
    }
    await tx
      .update(supportChats)
      .set({
        last_message_at: inserted.created_at,
        last_sender_role: 'user',
        user_last_read_at: inserted.created_at,
      })
      .where(eq(supportChats.id, chat.id));
    return {
      before: chat,
      chatId: chat.id,
      message: toMessage({ ...inserted, sender_name: null, attachment_id: attachmentId }, 'user'),
    };
  });

  if (opensUnreadBurst(before, 'user', before.admin_last_read_at)) {
    void notifyAdmins(user, chatId, body.message);
  }
  return message;
}

async function notifyAdmins(
  user: { id: string; name: string | null },
  chatId: string,
  text: string
): Promise<void> {
  try {
    const adminIds = (await listInstanceAdminIds()).filter((id) => id !== user.id);
    await createNotificationsForUsers(adminIds, {
      type: 'support_message',
      title: `Support-Chat: ${user.name ?? 'Neue Nachricht'}`,
      body: excerpt(text),
      actionUrl: `/admin/support/${chatId}`,
      groupKey: supportGroupKey(chatId),
      metadata: { chatId },
    });
  } catch (error) {
    log.error('[support] notifying admins failed', { chatId, error });
  }
}

export async function ownAttachment(
  userId: string,
  attachmentId: string
): Promise<{ mime: string; data: Buffer } | null> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ mime: supportAttachments.mime, data: supportAttachments.data })
    .from(supportAttachments)
    .innerJoin(supportMessages, eq(supportMessages.id, supportAttachments.message_id))
    .innerJoin(supportChats, eq(supportChats.id, supportMessages.chat_id))
    .where(and(eq(supportAttachments.id, attachmentId), eq(supportChats.user_id, userId)));
  return row ?? null;
}

// ── Admin side ──────────────────────────────────────────────────────────────

interface SummaryRow {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  last_message_at: Date | null;
  last_sender_role: SupportSenderRole | null;
  admin_last_read_at: Date | null;
  preview: string | null;
}

const SUMMARY_SELECT = `
  SELECT c.id, c.user_id, p.display_name AS user_name, p.email AS user_email,
         c.last_message_at, c.last_sender_role, c.admin_last_read_at,
         (SELECT m.body FROM support_messages m WHERE m.chat_id = c.id
           ORDER BY m.created_at DESC LIMIT 1) AS preview
  FROM support_chats c
  JOIN profiles p ON p.id = c.user_id`;

function toSummary(row: SummaryRow): AdminSupportChatSummary {
  const unanswered = row.last_sender_role === 'user';
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    lastMessageAt: row.last_message_at ? new Date(row.last_message_at).toISOString() : null,
    preview: row.preview ? excerpt(row.preview) : null,
    unanswered,
    unread:
      unanswered &&
      row.last_message_at !== null &&
      (row.admin_last_read_at === null ||
        new Date(row.admin_last_read_at) < new Date(row.last_message_at)),
  };
}

export async function listChats(): Promise<AdminSupportChatSummary[]> {
  const rows = await getPostgresInstance().query<SummaryRow>(
    `${SUMMARY_SELECT}
     WHERE c.last_message_at IS NOT NULL
     ORDER BY (c.last_sender_role = 'user') DESC, c.last_message_at DESC
     LIMIT ${LIST_LIMIT}`,
    [],
    { table: 'support_chats' }
  );
  return rows.map(toSummary);
}

export async function countUnansweredChats(): Promise<number> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(supportChats)
    .where(eq(supportChats.last_sender_role, 'user'));
  return row?.n ?? 0;
}

/** One chat for the admin view; opening it marks it read for every admin. */
export async function readChatAsAdmin(
  adminId: string,
  chatId: string
): Promise<AdminSupportChatResponse | null> {
  const db = getDrizzleInstance();
  const updated = await db
    .update(supportChats)
    .set({ admin_last_read_at: sql`now()` })
    .where(eq(supportChats.id, chatId))
    .returning({ id: supportChats.id });
  if (updated.length === 0) return null;
  await markGroupAsRead(supportGroupKey(chatId), adminId);
  const row = await getPostgresInstance().queryOne<SummaryRow>(
    `${SUMMARY_SELECT} WHERE c.id = $1`,
    [chatId],
    { table: 'support_chats' }
  );
  if (!row) return null;
  return { chat: toSummary(row), messages: await loadMessages(chatId, 'admin') };
}

export async function replyAsAdmin(
  admin: { id: string; name: string | null },
  chatId: string,
  text: string
): Promise<SupportMessage | null> {
  const db = getDrizzleInstance();
  const result = await db.transaction(async (tx) => {
    const [chat] = await tx
      .select()
      .from(supportChats)
      .where(eq(supportChats.id, chatId))
      .for('update');
    if (!chat) return null;
    const [inserted] = await tx
      .insert(supportMessages)
      .values({ chat_id: chatId, sender_id: admin.id, sender_role: 'admin', body: text })
      .returning();
    await tx
      .update(supportChats)
      .set({
        last_message_at: inserted.created_at,
        last_sender_role: 'admin',
        admin_last_read_at: inserted.created_at,
      })
      .where(eq(supportChats.id, chatId));
    return { before: chat, inserted };
  });
  if (!result) return null;

  if (opensUnreadBurst(result.before, 'admin', result.before.user_last_read_at)) {
    createNotification({
      userId: result.before.user_id,
      type: 'support_reply',
      title: `Neue Antwort vom ${SUPPORT_SENDER_LABEL}`,
      body: excerpt(text),
      actionUrl: '/?support=1',
      groupKey: supportGroupKey(chatId),
      metadata: { chatId },
    }).catch((error: unknown) => {
      log.error('[support] notifying user failed', { chatId, error });
    });
  }

  return toMessage({ ...result.inserted, sender_name: admin.name, attachment_id: null }, 'admin');
}

export async function anyAttachment(
  attachmentId: string
): Promise<{ mime: string; data: Buffer } | null> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ mime: supportAttachments.mime, data: supportAttachments.data })
    .from(supportAttachments)
    .where(eq(supportAttachments.id, attachmentId));
  return row ?? null;
}

export const toDataUrl = (att: { mime: string; data: Buffer }): string =>
  `data:${att.mime};base64,${att.data.toString('base64')}`;
