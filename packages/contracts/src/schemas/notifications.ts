/**
 * Zod schemas for notifications endpoints.
 * Mirrors apps/api/routes/notifications/index.ts.
 *
 * NOTE: The /stream SSE endpoint is NOT contracted — it uses
 * text/event-stream which ts-rest cannot model. It stays on the legacy router.
 */
import { z } from 'zod';

// ── Enums (single source of truth for client + server) ───────────────────────

/**
 * All notification types the platform can emit. Kept in sync with the
 * `notifications.type` text column in Postgres and the dispatcher in
 * apps/api/services/notifications/NotificationService.ts.
 *
 * Adding a new type: add it here, then update
 * apps/api/services/notifications/notificationPreferences.ts
 * (DEFAULT_CHANNEL_PREFERENCES) and the frontend notificationConfig.
 */
export const notificationTypeSchema = z.enum([
  'document_shared',
  'document_permission_changed',
  'document_access_revoked',
  'board_updates',
  'board_comment_added',
  'board_comment_reply',
  'board_user_mentioned',
  'board_card_assigned',
  'board_card_status_changed',
  'board_attachment_added',
  'board_due_date_reminder',
  'board_card_watching',
  'group_member_joined',
  'group_member_left',
  'group_role_changed',
  'group_content_shared',
  'group_comment_added',
  'group_post_created',
  'group_chat_message',
  'group_user_mentioned',
  'group_mention_all',
  'group_deleted',
  'group_join_requested',
  'group_join_approved',
  'group_join_denied',
  'group_content_reported',
  'transfer_downloaded',
  'notebook_liked',
  'template_liked',
  'wolke_new_files',
  'agent_task_completed',
  'agent_task_failed',
  'agent_task_awaiting_review',
  'new_avatars',
  'template_approved',
  'template_rejected',
  'daily_briefing',
  'friend_message',
  // A friend needs the person: it paused itself after repeated failed runs.
  'friend_attention',
  'video_ai_ready',
  'video_ai_failed',
  'support_message',
  'support_reply',
  // A Chatbot needs its owner: day limit reached, or most visitors found its answers unhelpful.
  'chatbot_attention',
  'meeting_ready',
  'meeting_failed',
  /** To the owner of a Terminumfrage. */
  'schedule_poll_answer',
  /** To everybody with an account who answered it. */
  'schedule_poll_decided',
  /** To who asked to be reminded of an appointment. */
  'calendar_event_reminder',
  /** To the members of a project: a new appointment; one that was moved or is off. */
  'calendar_event_created',
  'calendar_event_changed',
  // Sites: eine gekaufte Domain muss verlängert werden oder wurde gekündigt.
  'site_domain_renewal',
  // „Next“: ein Admin hat eine angefragte Funktion freigeschaltet.
  'early_access_granted',
  /** A mail arrived in the own Mail-Eingang. */
  'mail_inbox_message',
]);
export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const notificationChannelSchema = z.enum(['email', 'push', 'in_app']);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

// ── Sub-schemas ──────────────────────────────────────────────────────────────

export const notificationSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  type: notificationTypeSchema,
  title: z.string(),
  body: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  action_url: z.string().nullable(),
  group_key: z.string().nullable(),
  is_read: z.boolean(),
  read_at: z.string().nullable(),
  created_at: z.string(),
});
export type NotificationDto = z.infer<typeof notificationSchema>;

export const notifChannelPreferencesSchema = z.object({
  email: z.boolean(),
  push: z.boolean(),
  in_app: z.boolean(),
});
export type NotifChannelPreferences = z.infer<typeof notifChannelPreferencesSchema>;

/**
 * Simplified notification level. 'low' | 'medium' | 'high' are the three user
 * presets (Wenig/Mittel/Viele); 'custom' is derived when the resolved
 * preferences match no preset (the user fine-tuned channels in expert mode).
 */
export const notificationLevelSchema = z.enum(['low', 'medium', 'high', 'custom']);
export type NotificationLevel = z.infer<typeof notificationLevelSchema>;

export const notificationPreferencesResponseSchema = z.object({
  success: z.boolean(),
  level: notificationLevelSchema,
  preferences: z.record(z.string(), notifChannelPreferencesSchema),
  defaults: z.record(z.string(), notifChannelPreferencesSchema),
});

// ── Request bodies ───────────────────────────────────────────────────────────

export const updateNotificationPreferencesBodySchema = z.object({
  category: z.string(),
  channels: z.object({
    email: z.boolean().nullish(),
    push: z.boolean().nullish(),
    in_app: z.boolean().nullish(),
  }),
});

export const setNotificationLevelBodySchema = z.object({
  level: z.enum(['low', 'medium', 'high']),
});

// ── Response schemas ─────────────────────────────────────────────────────────

export const notificationsListResponseSchema = z.array(notificationSchema);

export const unreadCountResponseSchema = z.object({
  count: z.number(),
});

export const notificationSuccessResponseSchema = z.object({
  success: z.boolean(),
});

export const notificationsErrorResponseSchema = z.object({
  error: z.string(),
});

// ── Push (App) ───────────────────────────────────────────────────────────────

/**
 * Which notification types may go out as an app push, grouped the way the app
 * shows its switches. A type missing here never pushes, whatever the stored
 * preference says. `priority` maps to APNs 10/5 and FCM HIGH/NORMAL: `normal`
 * lets the OS batch delivery to save battery and data.
 */
export const PUSH_NOTIFICATION_GROUPS = [
  {
    id: 'personal',
    label: 'Persönlich an Dich',
    priority: 'high',
    types: [
      'group_user_mentioned',
      'board_user_mentioned',
      'board_comment_reply',
      'board_card_assigned',
      'document_shared',
      'group_join_approved',
      'support_reply',
      'friend_attention',
      'chatbot_attention',
      'calendar_event_changed',
      'mail_inbox_message',
    ],
  },
  {
    id: 'tasks',
    label: 'Aufgaben und Ergebnisse',
    priority: 'high',
    types: [
      'agent_task_completed',
      'agent_task_failed',
      'agent_task_awaiting_review',
      'video_ai_ready',
      'video_ai_failed',
      'schedule_poll_decided',
    ],
  },
  {
    id: 'deadlines',
    label: 'Fristen',
    priority: 'high',
    types: ['board_due_date_reminder', 'calendar_event_reminder'],
  },
  {
    id: 'briefing',
    label: 'Tagesbriefing',
    priority: 'high',
    types: ['daily_briefing'],
  },
  {
    id: 'activity',
    label: 'Aktivität in Projekten',
    priority: 'normal',
    types: [
      'group_post_created',
      'group_comment_added',
      'group_content_shared',
      'group_join_requested',
      'group_mention_all',
      'board_comment_added',
      'calendar_event_created',
    ],
  },
] as const satisfies readonly {
  id: string;
  label: string;
  priority: 'high' | 'normal';
  types: readonly NotificationType[];
}[];

export type PushGroupId = (typeof PUSH_NOTIFICATION_GROUPS)[number]['id'];
export type PushPriority = (typeof PUSH_NOTIFICATION_GROUPS)[number]['priority'];

const PUSH_PRIORITY_BY_TYPE: ReadonlyMap<NotificationType, PushPriority> = new Map(
  PUSH_NOTIFICATION_GROUPS.flatMap((g) => g.types.map((t) => [t, g.priority] as const))
);

/** Push priority of a type, or null when the type never pushes. */
export function pushPriorityOf(type: NotificationType): PushPriority | null {
  return PUSH_PRIORITY_BY_TYPE.get(type) ?? null;
}
