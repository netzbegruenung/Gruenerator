/**
 * Support: threads between a person and the instance admins, one per problem.
 *
 * A thread starts with the person's first message; its title is the start of
 * that message. Status is `open` or `resolved`; either side can resolve or
 * reopen, and any new message reopens a resolved thread. "Unbeantwortet" is an
 * open thread whose `last_sender_role = 'user'`. Read state is one timestamp
 * per side; all admins share one, because the inbox is shared.
 *
 * Notifications bundle per burst: the other side is notified (bell + email)
 * only for the first message it has not read yet, so five quick messages are
 * one email, not five. Bell entries carry `group_key = support:<threadId>` and
 * are marked read when the thread is opened.
 */
import {
  type AdminSupportThreadResponse,
  type AdminSupportThreadSummary,
  type FeedbackPageContext,
  type SupportGithubIssue,
  type SupportIssueCreateBody,
  type SupportMessage,
  type SupportSendBody,
  type SupportSenderRole,
  type SupportThreadResponse,
  type SupportThreadStatus,
  type SupportThreadSummary,
} from '@gruenerator/contracts';
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';

import { profiles } from '../../database/schema/core.js';
import {
  type SupportThreadRow,
  supportAttachments,
  supportMessages,
  supportThreads,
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

import { githubIssuesConfigured, labelsFor, postGithubIssue } from './githubIssues.js';
import { scrubIssueText } from './issueScrub.js';
import { loadIssueThread } from './supportIssueDraft.js';

const log = createLogger('supportService');

/** What the person sees as sender of every admin reply. */
export const SUPPORT_SENDER_LABEL = 'Grünerator-Support';
const SCREENSHOT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SCREENSHOT_MAX_BYTES = 8 * 1024 * 1024;
const PREVIEW_CHARS = 140;
const TITLE_CHARS = 80;
const LIST_LIMIT = 300;

export const supportGroupKey = (threadId: string): string => `support:${threadId}`;

type Tx = Parameters<Parameters<ReturnType<typeof getDrizzleInstance>['transaction']>[0]>[0];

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

async function loadMessages(threadId: string, view: 'user' | 'admin'): Promise<SupportMessage[]> {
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
    .where(eq(supportMessages.thread_id, threadId))
    .orderBy(asc(supportMessages.created_at));
  return rows.map((row) => toMessage(row, view));
}

/**
 * True when the recipient side has already read everything before this
 * message — i.e. this message opens a new unread burst for them.
 */
function opensUnreadBurst(
  before: SupportThreadRow,
  sender: SupportSenderRole,
  recipientReadAt: Date | null
): boolean {
  if (!before.last_message_at || before.last_sender_role !== sender) return true;
  return recipientReadAt !== null && recipientReadAt >= before.last_message_at;
}

function flatten(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function clip(text: string, max: number): string {
  const flat = flatten(text);
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const excerpt = (text: string): string => clip(text, PREVIEW_CHARS);

/**
 * The attached screenshot is not a JPEG/PNG/WebP data URL within the size cap.
 * Rejected rather than dropped: the person must learn their image did not arrive.
 */
export class InvalidScreenshotError extends Error {
  constructor() {
    super('invalid support screenshot');
    this.name = 'InvalidScreenshotError';
  }
}

function decodeScreenshot(
  screenshot: string | null | undefined,
  userId: string
): { mime: string; data: Buffer } | null {
  if (!screenshot) return null;
  const decoded = decodeDataUrl(screenshot, {
    expectedType: 'image',
    maxBytes: SCREENSHOT_MAX_BYTES,
  });
  if (decoded && SCREENSHOT_TYPES.has(decoded.mediaType)) {
    return { mime: decoded.mediaType, data: decoded.buffer };
  }
  log.warn('[support] rejecting malformed screenshot', { userId });
  throw new InvalidScreenshotError();
}

// ── Summaries ───────────────────────────────────────────────────────────────

interface SummaryRow {
  id: string;
  user_id: string;
  title: string;
  status: SupportThreadStatus;
  user_name: string | null;
  user_email: string | null;
  last_message_at: Date | null;
  last_sender_role: SupportSenderRole | null;
  user_last_read_at: Date | null;
  admin_last_read_at: Date | null;
  github_issue_number: number | null;
  github_issue_url: string | null;
  preview: string | null;
}

const SUMMARY_SELECT = `
  SELECT t.id, t.user_id, t.title, t.status, p.display_name AS user_name, p.email AS user_email,
         t.last_message_at, t.last_sender_role, t.user_last_read_at, t.admin_last_read_at,
         t.github_issue_number, t.github_issue_url,
         (SELECT m.body FROM support_messages m WHERE m.thread_id = t.id
           ORDER BY m.created_at DESC LIMIT 1) AS preview
  FROM support_threads t
  JOIN profiles p ON p.id = t.user_id`;

/** The other side wrote last, after this side's last read. */
function unreadFor(row: SummaryRow, side: SupportSenderRole): boolean {
  const readAt = side === 'user' ? row.user_last_read_at : row.admin_last_read_at;
  return (
    row.last_sender_role !== null &&
    row.last_sender_role !== side &&
    row.last_message_at !== null &&
    (readAt === null || new Date(readAt) < new Date(row.last_message_at))
  );
}

function toSummary(row: SummaryRow, side: SupportSenderRole): SupportThreadSummary {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    lastMessageAt: row.last_message_at ? new Date(row.last_message_at).toISOString() : null,
    preview: row.preview ? excerpt(row.preview) : null,
    unread: unreadFor(row, side),
  };
}

function toAdminSummary(row: SummaryRow): AdminSupportThreadSummary {
  return {
    ...toSummary(row, 'admin'),
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    unanswered: row.status === 'open' && row.last_sender_role === 'user',
    githubIssue:
      row.github_issue_number !== null && row.github_issue_url !== null
        ? { number: row.github_issue_number, url: row.github_issue_url }
        : null,
  };
}

async function summaryRow(threadId: string): Promise<SummaryRow | null> {
  return getPostgresInstance().queryOne<SummaryRow>(
    `${SUMMARY_SELECT} WHERE t.id = $1`,
    [threadId],
    {
      table: 'support_threads',
    }
  );
}

// ── Writing ─────────────────────────────────────────────────────────────────

/** Inserts a message, moves the thread forward and reopens it. Caller holds the row lock. */
async function appendMessage(
  tx: Tx,
  thread: SupportThreadRow,
  sender: { id: string; role: SupportSenderRole },
  body: string,
  pageContext: FeedbackPageContext | null,
  screenshot: { mime: string; data: Buffer } | null
): Promise<{ inserted: typeof supportMessages.$inferSelect; attachmentId: string | null }> {
  const [inserted] = await tx
    .insert(supportMessages)
    .values({
      thread_id: thread.id,
      sender_id: sender.id,
      sender_role: sender.role,
      body,
      page_context: pageContext,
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
    .update(supportThreads)
    .set({
      last_message_at: inserted.created_at,
      last_sender_role: sender.role,
      status: 'open',
      resolved_at: null,
      ...(sender.role === 'user'
        ? { user_last_read_at: inserted.created_at }
        : { admin_last_read_at: inserted.created_at }),
    })
    .where(eq(supportThreads.id, thread.id));
  return { inserted, attachmentId };
}

async function notifyAdmins(
  user: { id: string; name: string | null },
  threadId: string,
  title: string,
  text: string
): Promise<void> {
  try {
    const adminIds = (await listInstanceAdminIds()).filter((id) => id !== user.id);
    await createNotificationsForUsers(adminIds, {
      type: 'support_message',
      title: `Support: ${user.name ?? 'Neue Nachricht'} – ${title}`,
      body: excerpt(text),
      actionUrl: `/admin/support/${threadId}`,
      groupKey: supportGroupKey(threadId),
      metadata: { threadId },
    });
  } catch (error) {
    log.error('[support] notifying admins failed', { threadId, error });
  }
}

function notifyUser(userId: string, threadId: string, text: string): void {
  createNotification({
    userId,
    type: 'support_reply',
    title: `Neue Antwort vom ${SUPPORT_SENDER_LABEL}`,
    body: excerpt(text),
    actionUrl: `/?support=${threadId}`,
    groupKey: supportGroupKey(threadId),
    metadata: { threadId },
  }).catch((error: unknown) => {
    log.error('[support] notifying user failed', { threadId, error });
  });
}

// ── Person side ─────────────────────────────────────────────────────────────

export async function listOwnThreads(userId: string): Promise<SupportThreadSummary[]> {
  const rows = await getPostgresInstance().query<SummaryRow>(
    `${SUMMARY_SELECT}
     WHERE t.user_id = $1
     ORDER BY (t.status = 'open') DESC, t.last_message_at DESC NULLS LAST
     LIMIT ${LIST_LIMIT}`,
    [userId],
    { table: 'support_threads' }
  );
  return rows.map((row) => toSummary(row, 'user'));
}

/** One own thread; opening it marks every admin reply in it as read. */
export async function readOwnThread(
  userId: string,
  threadId: string
): Promise<SupportThreadResponse | null> {
  const db = getDrizzleInstance();
  const updated = await db
    .update(supportThreads)
    .set({ user_last_read_at: sql`now()` })
    .where(and(eq(supportThreads.id, threadId), eq(supportThreads.user_id, userId)))
    .returning({ id: supportThreads.id });
  if (updated.length === 0) return null;
  await markGroupAsRead(supportGroupKey(threadId), userId);
  const row = await summaryRow(threadId);
  if (!row) return null;
  return { thread: toSummary(row, 'user'), messages: await loadMessages(threadId, 'user') };
}

export async function countUnreadReplies(userId: string): Promise<number> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(supportMessages)
    .innerJoin(supportThreads, eq(supportThreads.id, supportMessages.thread_id))
    .where(
      and(
        eq(supportThreads.user_id, userId),
        eq(supportMessages.sender_role, 'admin'),
        sql`(${supportThreads.user_last_read_at} IS NULL OR ${supportMessages.created_at} > ${supportThreads.user_last_read_at})`
      )
    );
  return row?.n ?? 0;
}

export async function createThread(
  user: { id: string; name: string | null },
  body: SupportSendBody
): Promise<{ thread: SupportThreadSummary; message: SupportMessage }> {
  const db = getDrizzleInstance();
  const screenshot = decodeScreenshot(body.screenshot, user.id);
  const title = clip(body.message, TITLE_CHARS);

  const { threadId, message } = await db.transaction(async (tx) => {
    const [thread] = await tx
      .insert(supportThreads)
      .values({ user_id: user.id, title })
      .returning();
    const { inserted, attachmentId } = await appendMessage(
      tx,
      thread,
      { id: user.id, role: 'user' },
      body.message,
      body.pageContext ?? null,
      screenshot
    );
    return {
      threadId: thread.id,
      message: toMessage({ ...inserted, sender_name: null, attachment_id: attachmentId }, 'user'),
    };
  });

  void notifyAdmins(user, threadId, title, body.message);
  const row = await summaryRow(threadId);
  if (!row) throw new Error(`support thread ${threadId} vanished after insert`);
  return { thread: toSummary(row, 'user'), message };
}

export async function sendUserMessage(
  user: { id: string; name: string | null },
  threadId: string,
  body: SupportSendBody
): Promise<SupportMessage | null> {
  const db = getDrizzleInstance();
  const screenshot = decodeScreenshot(body.screenshot, user.id);

  const result = await db.transaction(async (tx) => {
    // Row lock: two quick sends must not both see the same "before" state.
    const [thread] = await tx
      .select()
      .from(supportThreads)
      .where(and(eq(supportThreads.id, threadId), eq(supportThreads.user_id, user.id)))
      .for('update');
    if (!thread) return null;
    const { inserted, attachmentId } = await appendMessage(
      tx,
      thread,
      { id: user.id, role: 'user' },
      body.message,
      body.pageContext ?? null,
      screenshot
    );
    return {
      before: thread,
      message: toMessage({ ...inserted, sender_name: null, attachment_id: attachmentId }, 'user'),
    };
  });
  if (!result) return null;

  if (opensUnreadBurst(result.before, 'user', result.before.admin_last_read_at)) {
    void notifyAdmins(user, threadId, result.before.title, body.message);
  }
  return result.message;
}

async function setStatus(
  threadId: string,
  status: SupportThreadStatus,
  ownerId: string | null
): Promise<boolean> {
  const db = getDrizzleInstance();
  const updated = await db
    .update(supportThreads)
    .set({ status, resolved_at: status === 'resolved' ? sql`now()` : null })
    .where(
      ownerId === null
        ? eq(supportThreads.id, threadId)
        : and(eq(supportThreads.id, threadId), eq(supportThreads.user_id, ownerId))
    )
    .returning({ id: supportThreads.id });
  return updated.length > 0;
}

export async function setOwnThreadStatus(
  userId: string,
  threadId: string,
  status: SupportThreadStatus
): Promise<SupportThreadSummary | null> {
  if (!(await setStatus(threadId, status, userId))) return null;
  const row = await summaryRow(threadId);
  return row ? toSummary(row, 'user') : null;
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
    .innerJoin(supportThreads, eq(supportThreads.id, supportMessages.thread_id))
    .where(and(eq(supportAttachments.id, attachmentId), eq(supportThreads.user_id, userId)));
  return row ?? null;
}

// ── Admin side ──────────────────────────────────────────────────────────────

export async function listThreads(
  status: SupportThreadStatus
): Promise<AdminSupportThreadSummary[]> {
  const rows = await getPostgresInstance().query<SummaryRow>(
    `${SUMMARY_SELECT}
     WHERE t.status = $1 AND t.last_message_at IS NOT NULL
     ORDER BY (t.last_sender_role = 'user') DESC, t.last_message_at DESC
     LIMIT ${LIST_LIMIT}`,
    [status],
    { table: 'support_threads' }
  );
  return rows.map(toAdminSummary);
}

export async function countUnansweredThreads(): Promise<number> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(supportThreads)
    .where(and(eq(supportThreads.status, 'open'), eq(supportThreads.last_sender_role, 'user')));
  return row?.n ?? 0;
}

/** One thread for the admin view; opening it marks it read for every admin. */
export async function readThreadAsAdmin(
  adminId: string,
  threadId: string
): Promise<AdminSupportThreadResponse | null> {
  const db = getDrizzleInstance();
  const updated = await db
    .update(supportThreads)
    .set({ admin_last_read_at: sql`now()` })
    .where(eq(supportThreads.id, threadId))
    .returning({ id: supportThreads.id });
  if (updated.length === 0) return null;
  await markGroupAsRead(supportGroupKey(threadId), adminId);
  const row = await summaryRow(threadId);
  if (!row) return null;
  return {
    thread: toAdminSummary(row),
    messages: await loadMessages(threadId, 'admin'),
    issueToolEnabled: githubIssuesConfigured(),
  };
}

export async function replyAsAdmin(
  admin: { id: string; name: string | null },
  threadId: string,
  text: string
): Promise<SupportMessage | null> {
  const db = getDrizzleInstance();
  const result = await db.transaction(async (tx) => {
    const [thread] = await tx
      .select()
      .from(supportThreads)
      .where(eq(supportThreads.id, threadId))
      .for('update');
    if (!thread) return null;
    const { inserted } = await appendMessage(
      tx,
      thread,
      { id: admin.id, role: 'admin' },
      text,
      null,
      null
    );
    return { before: thread, inserted };
  });
  if (!result) return null;

  if (opensUnreadBurst(result.before, 'admin', result.before.user_last_read_at)) {
    notifyUser(result.before.user_id, threadId, text);
  }
  return toMessage({ ...result.inserted, sender_name: admin.name, attachment_id: null }, 'admin');
}

export async function setThreadStatusAsAdmin(
  threadId: string,
  status: SupportThreadStatus
): Promise<AdminSupportThreadSummary | null> {
  if (!(await setStatus(threadId, status, null))) return null;
  const row = await summaryRow(threadId);
  return row ? toAdminSummary(row) : null;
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

// ── GitHub issues ───────────────────────────────────────────────────────────

export type CreateIssueResult =
  { kind: 'created'; issue: SupportGithubIssue } | { kind: 'exists' } | { kind: 'not_found' };

/** A reservation older than this was left behind by a crash and is free again. */
const ISSUE_RESERVATION_STALE = sql`now() - interval '60 seconds'`;
const ISSUE_STORE_ATTEMPTS = 4;
const ISSUE_STORE_RETRY_MS = 250;

/**
 * Sends what the admin approved to GitHub. The thread is reserved first
 * (`github_issue_pending_at`), so a double click or two admins create one
 * issue; a GitHub failure releases it and rethrows.
 */
export async function createIssueForThread(
  threadId: string,
  input: SupportIssueCreateBody
): Promise<CreateIssueResult> {
  const thread = await loadIssueThread(threadId);
  if (!thread) return { kind: 'not_found' };

  const db = getDrizzleInstance();
  const reserved = await db
    .update(supportThreads)
    .set({ github_issue_pending_at: sql`now()` })
    .where(
      and(
        eq(supportThreads.id, threadId),
        isNull(supportThreads.github_issue_number),
        or(
          isNull(supportThreads.github_issue_pending_at),
          lt(supportThreads.github_issue_pending_at, ISSUE_RESERVATION_STALE)
        )
      )
    )
    .returning({ id: supportThreads.id });
  if (reserved.length === 0) return { kind: 'exists' };

  let issue: SupportGithubIssue;
  try {
    issue = await postGithubIssue({
      title: scrubIssueText(input.title, thread.person),
      body: scrubIssueText(input.body, thread.person),
      labels: labelsFor(input.kind, input.area),
    });
  } catch (error) {
    await db
      .update(supportThreads)
      .set({ github_issue_pending_at: null })
      .where(eq(supportThreads.id, threadId))
      .catch((releaseError: unknown) =>
        log.error('[support] releasing the issue reservation failed', { threadId, releaseError })
      );
    throw error;
  }
  // The issue exists on GitHub now. If this write is lost, the reservation goes
  // stale after a minute and the next click creates a duplicate, so a transient
  // database error gets retried. A database that stays down also refuses the
  // next reservation, so it cannot cause a duplicate either.
  for (let attempt = 1; ; attempt++) {
    try {
      await db
        .update(supportThreads)
        .set({
          github_issue_pending_at: null,
          github_issue_number: issue.number,
          github_issue_url: issue.url,
        })
        .where(eq(supportThreads.id, threadId));
      break;
    } catch (error) {
      if (attempt >= ISSUE_STORE_ATTEMPTS) {
        log.error('[support] storing the created issue failed', { threadId, issue, error });
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, ISSUE_STORE_RETRY_MS * attempt));
    }
  }
  return { kind: 'created', issue };
}
