import { pushPriorityOf } from '@gruenerator/contracts';
import { and, count, eq, inArray, lt, sql, type InferSelectModel } from 'drizzle-orm';

import { group_memberships, notifications, profiles } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import {
  sendBoardNotificationEmail,
  sendDocumentNotificationEmail,
  sendNotificationEmail,
} from '../../services/email/index.js';
import { createLogger } from '../../utils/logger.js';
import { deliverPush } from '../push/pushDelivery.js';

import {
  getProfileForDelivery,
  resolveChannelPreferences,
  shouldDeliver,
} from './notificationPreferences.js';
import { publishNotification } from './notificationPubSub.js';

import type {
  Notification,
  ChannelPreferences,
  CreateNotificationParams,
  NotificationListOptions,
  NotificationType,
} from './types.js';
import type { GroupEmailNotifications } from '@gruenerator/contracts';

// Types that have a dedicated, richer email template fired at the call site
// (e.g. permissionsController → sendDocumentShareEmail). The central
// dispatcher must skip these to avoid double-sending.
const EMAIL_HANDLED_ELSEWHERE: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'document_shared',
]);

// Types delivered exclusively in-app (no push, no email) regardless of importance
// tier — e.g. one-off product announcements where a mass email/push is unwanted.
const IN_APP_ONLY: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'new_avatars',
  // Daily — no email from here: Groala mails the briefing itself, only for those
  // who switched it on. Push still goes out (group `briefing`).
  'daily_briefing',
  // Grünerator Friends: höchstens eine je Friend und Tag, die Seitenleiste markiert sie.
  'friend_message',
]);

// Project notifications that address the member directly. Under the project
// email setting 'mentions' (the default) only these still mail; feed news
// (posts, shares, comments, chat, joins) stays in the bell.
const GROUP_PERSONAL_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'group_user_mentioned',
  'group_mention_all',
  'group_join_requested',
  'group_join_approved',
  'group_join_denied',
  'group_role_changed',
  'group_content_reported',
  'group_deleted',
  // Off or moved: everybody who meant to come has to know.
  'calendar_event_changed',
]);

type NotificationRow = InferSelectModel<typeof notifications>;

const log = createLogger('NotificationService');

function toNotification(row: NotificationRow): Notification {
  return {
    ...row,
    type: row.type as NotificationType,
    read_at: row.read_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString(),
  };
}

/** Read a non-empty string field from notification metadata, else null. */
function metaStr(metadata: Record<string, unknown>, key: string): string | null {
  const v = metadata[key];
  return typeof v === 'string' && v ? v : null;
}

/** Read a string-array field from notification metadata, else []. */
function metaStrArray(metadata: Record<string, unknown>, key: string): string[] {
  const v = metadata[key];
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : [];
}

interface EmailRecipient {
  email?: string | null | undefined;
  display_name?: string | null | undefined;
}

function fireEmail(
  userId: string,
  profile: EmailRecipient | null,
  title: string,
  body: string | null,
  type: NotificationType,
  actionUrl: string | null | undefined,
  metadata: Record<string, unknown>
) {
  const recipientEmail = profile?.email;
  if (!recipientEmail) {
    log.warn('[NotificationService] Email channel enabled but profile has no email', {
      userId,
      type,
    });
    return;
  }

  const recipientName = profile?.display_name ?? null;
  const onError = (err: unknown) => {
    log.warn('Failed to send notification email', {
      userId,
      type,
      error: err instanceof Error ? err.message : String(err),
    });
  };

  // Board notifications: render the rich card-preview email when the firing site
  // enriched metadata with a card snapshot; otherwise fall back to generic.
  const cardTitle = metaStr(metadata, 'cardTitle');
  const eventText = metaStr(metadata, 'eventText');
  if (type.startsWith('board_') && (cardTitle || eventText)) {
    sendBoardNotificationEmail({
      recipientEmail,
      ...(recipientName != null && { recipientName }),
      title,
      actionUrl: actionUrl ?? null,
      fields: {
        cardTitle,
        boardTitle: metaStr(metadata, 'boardTitle'),
        descriptionSnippet: metaStr(metadata, 'descriptionSnippet'),
        statusLabel: metaStr(metadata, 'statusLabel'),
        statusColor: metaStr(metadata, 'statusColor'),
        dueDate: metaStr(metadata, 'dueDate'),
        assigneeNames: metaStrArray(metadata, 'assigneeNames'),
        labelNames: metaStrArray(metadata, 'labelNames'),
        eventText,
      },
    }).catch(onError);
    return;
  }

  // Document notifications (permission changed / revoked / group share): rich
  // preview email when the firing site supplied a doc title/preview.
  const docTitle = metaStr(metadata, 'docTitle');
  const docPreview = metaStr(metadata, 'docPreview');
  if (
    (type.startsWith('document_') || type === 'group_content_shared') &&
    (docTitle || docPreview)
  ) {
    sendDocumentNotificationEmail({
      recipientEmail,
      ...(recipientName != null && { recipientName }),
      title,
      actionUrl: actionUrl ?? null,
      fields: {
        body,
        docTitle,
        actorName: metaStr(metadata, 'actorName'),
        permissionLabel: metaStr(metadata, 'permissionLabel'),
        previewSnippet: docPreview,
      },
    }).catch(onError);
    return;
  }

  sendNotificationEmail({
    recipientEmail,
    ...(recipientName != null && { recipientName }),
    title,
    body,
    actionUrl: actionUrl ?? null,
  }).catch(onError);
}

/** Fire-and-forget like email: a push failure never fails the notification. */
function firePush(rows: NotificationRow[]) {
  if (rows.length === 0) return;
  deliverPush(rows).catch((err: unknown) => {
    log.warn('Failed to deliver push notifications', {
      count: rows.length,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}

/**
 * Resolve the group a notification belongs to, if any. Group notifications
 * carry the id in `metadata.groupId` (and mirror it in `groupKey` as
 * `group:<id>`); non-group notifications have neither.
 */
function resolveGroupId(
  metadata: Record<string, unknown>,
  groupKey: string | undefined
): string | null {
  if (typeof metadata.groupId === 'string' && metadata.groupId) return metadata.groupId;
  if (groupKey?.startsWith('group:')) return groupKey.slice('group:'.length) || null;
  return null;
}

/**
 * The member's email setting for this project, or null when they hold no
 * membership (e.g. a denied join request). Fail-open: any error resolves to
 * null so notifications are never silently suppressed by an infra hiccup.
 */
async function groupEmailSettingFor(
  userId: string,
  groupId: string
): Promise<GroupEmailNotifications | null> {
  try {
    const db = getDrizzleInstance();
    const rows = await db
      .select({ level: group_memberships.email_notifications })
      .from(group_memberships)
      .where(and(eq(group_memberships.group_id, groupId), eq(group_memberships.user_id, userId)))
      .limit(1);
    return rows[0]?.level ?? null;
  } catch (err) {
    log.warn('Failed to check group email setting', {
      userId,
      groupId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/** Whether the member's project email setting lets this type mail at all. */
function groupAllowsEmail(
  type: NotificationType,
  groupEmail: GroupEmailNotifications | null
): boolean {
  if (groupEmail === 'none') return false;
  if (groupEmail === 'mentions') return GROUP_PERSONAL_TYPES.has(type);
  return true;
}

/**
 * The one decision which channels a notification goes out on, shared by the
 * single and the bulk writer so the two can never disagree.
 */
function pickChannels(
  type: NotificationType,
  prefs: ChannelPreferences,
  groupEmail: GroupEmailNotifications | null,
  channelOverride: CreateNotificationParams['channelOverride']
): { inApp: boolean; email: boolean; push: boolean } {
  // A per-call override wins over the user's stored channel preference.
  const inApp = channelOverride?.in_app ?? prefs.in_app;
  // The project email setting only narrows the noisy channel (email); the
  // in-app notification is still recorded so nothing is lost.
  const email =
    groupAllowsEmail(type, groupEmail) &&
    !EMAIL_HANDLED_ELSEWHERE.has(type) &&
    !IN_APP_ONLY.has(type) &&
    (channelOverride?.email ?? prefs.email);
  // Push mirrors the bell to the phone: only allowlisted types, the same
  // project setting as email (`none` = muted, `mentions` = personal only), and
  // never a type the user switched off in-app. The last rule matters because
  // the web UI showed no push column from 08/2026 on — a stored `push` value
  // there is the preset default, not a decision.
  const push =
    groupAllowsEmail(type, groupEmail) &&
    inApp &&
    pushPriorityOf(type) !== null &&
    (channelOverride?.push ?? prefs.push);
  return { inApp, email, push };
}

export async function createNotification(
  params: CreateNotificationParams
): Promise<NotificationRow | null> {
  const { userId, type, title, body, metadata = {}, actionUrl, groupKey, channelOverride } = params;

  const profile = await getProfileForDelivery(userId);

  const groupId = resolveGroupId(metadata, groupKey);
  const groupEmail = groupId ? await groupEmailSettingFor(userId, groupId) : null;

  const channels = pickChannels(
    type,
    {
      in_app: await shouldDeliver(userId, type, 'in_app', profile),
      email: await shouldDeliver(userId, type, 'email', profile),
      push: await shouldDeliver(userId, type, 'push', profile),
    },
    groupEmail,
    channelOverride
  );

  // Nothing to deliver on any channel — skip entirely.
  if (!channels.inApp && !channels.email && !channels.push) {
    return null;
  }

  // The in-system notification is the durable record and the floor: it is always
  // inserted whenever the notification is delivered on ANY channel, so email/push can
  // never fire without a matching in-system entry ("nothing is lost").
  const db = getDrizzleInstance();
  const rows = await db
    .insert(notifications)
    .values({
      user_id: userId,
      type,
      title,
      body: body ?? null,
      metadata: metadata,
      action_url: actionUrl ?? null,
      group_key: groupKey ?? null,
    })
    .returning();

  const notification = rows[0];

  publishNotification(userId, toNotification(notification)).catch((err: Error) => {
    log.warn('Failed to publish notification via Redis', { userId, error: err.message });
  });

  if (channels.email) fireEmail(userId, profile, title, body ?? null, type, actionUrl, metadata);
  if (channels.push) firePush([notification]);

  return notification;
}

/**
 * The same notification for many users in two round trips: one read for every
 * recipient's stored preference and project email setting, one multi-row insert. Channel
 * rules are those of `createNotification`. Users without a profile are skipped
 * (the insert's foreign key would reject them anyway). Returns the rows written.
 */
export async function createNotificationsForUsers(
  userIds: string[],
  params: Omit<CreateNotificationParams, 'userId'>
): Promise<NotificationRow[]> {
  const { type, title, body, metadata = {}, actionUrl, groupKey, channelOverride } = params;
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];

  const db = getDrizzleInstance();
  const groupId = resolveGroupId(metadata, groupKey);
  const recipients = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      display_name: profiles.display_name,
      stored: sql<unknown>`${profiles.user_defaults} -> 'notifications' -> ${type}`,
      groupEmail: groupId
        ? sql<GroupEmailNotifications | null>`${group_memberships.email_notifications}`
        : sql<GroupEmailNotifications | null>`NULL`,
    })
    .from(profiles)
    .leftJoin(
      group_memberships,
      and(
        eq(group_memberships.user_id, profiles.id),
        groupId ? eq(group_memberships.group_id, groupId) : sql`FALSE`
      )
    )
    .where(inArray(profiles.id, ids));

  if (recipients.length < ids.length) {
    const found = new Set(recipients.map((r) => r.id));
    log.warn('Skipped notification recipients without profile', {
      type,
      userIds: ids.filter((id) => !found.has(id)),
    });
  }

  const delivered = recipients.flatMap((r) => {
    const channels = pickChannels(
      type,
      resolveChannelPreferences(r.stored, type),
      r.groupEmail,
      channelOverride
    );
    return channels.inApp || channels.email || channels.push
      ? [{ recipient: r, email: channels.email, push: channels.push }]
      : [];
  });
  if (delivered.length === 0) return [];

  const rows = await db
    .insert(notifications)
    .values(
      delivered.map(({ recipient }) => ({
        user_id: recipient.id,
        type,
        title,
        body: body ?? null,
        metadata,
        action_url: actionUrl ?? null,
        group_key: groupKey ?? null,
      }))
    )
    .returning();

  const emailTo = new Map(
    delivered.filter((d) => d.email).map((d) => [d.recipient.id, d.recipient])
  );
  const pushTo = new Set(delivered.filter((d) => d.push).map((d) => d.recipient.id));
  // One batched push run for the whole chunk: one device lookup, not one per row.
  firePush(rows.filter((row) => pushTo.has(row.user_id)));
  for (const row of rows) {
    publishNotification(row.user_id, toNotification(row)).catch((err: Error) => {
      log.warn('Failed to publish notification via Redis', {
        userId: row.user_id,
        error: err.message,
      });
    });
    const recipient = emailTo.get(row.user_id);
    if (recipient)
      fireEmail(row.user_id, recipient, title, body ?? null, type, actionUrl, metadata);
  }

  return rows;
}

export async function getNotificationsForUser(
  userId: string,
  options: NotificationListOptions = {}
): Promise<NotificationRow[]> {
  const { limit = 20, offset = 0, unreadOnly = false } = options;

  const db = getDrizzleInstance();

  const conditions = unreadOnly
    ? and(eq(notifications.user_id, userId), eq(notifications.is_read, false))
    : eq(notifications.user_id, userId);

  return db
    .select()
    .from(notifications)
    .where(conditions)
    .orderBy(sql`${notifications.created_at} DESC`)
    .limit(limit)
    .offset(offset);
}

export async function getUnreadCount(userId: string): Promise<number> {
  const db = getDrizzleInstance();

  const result = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.user_id, userId), eq(notifications.is_read, false)));

  return result[0]?.value ?? 0;
}

export async function markAsRead(notificationId: string, userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .update(notifications)
    .set({ is_read: true, read_at: new Date() })
    .where(and(eq(notifications.id, notificationId), eq(notifications.user_id, userId)));
}

export async function markAllAsRead(userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .update(notifications)
    .set({ is_read: true, read_at: new Date() })
    .where(and(eq(notifications.user_id, userId), eq(notifications.is_read, false)));
}

/** Mark every notification of one group (`group_key`) of this user as read. */
export async function markGroupAsRead(groupKey: string, userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .update(notifications)
    .set({ is_read: true, read_at: new Date() })
    .where(
      and(
        eq(notifications.user_id, userId),
        eq(notifications.group_key, groupKey),
        eq(notifications.is_read, false)
      )
    );
}

/** Whether this user still has an unread notification of one group (`group_key`). */
export async function hasUnreadInGroup(groupKey: string, userId: string): Promise<boolean> {
  const rows = await getDrizzleInstance()
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.user_id, userId),
        eq(notifications.group_key, groupKey),
        eq(notifications.is_read, false)
      )
    )
    .limit(1);
  return rows.length > 0;
}

/** Delete the notifications of these groups for everybody, when what they point to is gone. */
export async function deleteNotificationGroups(groupKeys: string[]): Promise<void> {
  await getDrizzleInstance()
    .delete(notifications)
    .where(inArray(notifications.group_key, groupKeys));
}

/** Delete every notification of one group (`group_key`) of this user. */
export async function dismissGroup(groupKey: string, userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .delete(notifications)
    .where(and(eq(notifications.user_id, userId), eq(notifications.group_key, groupKey)));
}

export async function dismissNotification(notificationId: string, userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .delete(notifications)
    .where(and(eq(notifications.id, notificationId), eq(notifications.user_id, userId)));
}

export async function dismissAllNotifications(userId: string): Promise<void> {
  const db = getDrizzleInstance();
  await db.delete(notifications).where(eq(notifications.user_id, userId));
}

export async function deleteOldNotifications(daysOld: number = 90): Promise<number> {
  const db = getDrizzleInstance();

  const rows = await db
    .delete(notifications)
    .where(lt(notifications.created_at, sql`CURRENT_TIMESTAMP - make_interval(days => ${daysOld})`))
    .returning({ id: notifications.id });

  return rows.length;
}
