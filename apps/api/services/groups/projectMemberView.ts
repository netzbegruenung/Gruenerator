/**
 * Per-member project view: when the person last looked at the project, which
 * sidebar cards they hid and which view the project opens with
 * (`group_memberships.last_seen_at | hidden_sidebar_cards | start_view`).
 * Own membership only; no admin rights involved.
 */
import { type NotificationType, type ProjectView } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

type Postgres = Pick<ReturnType<typeof getPostgresInstance>, 'queryOne' | 'exec'>;

/**
 * What opening the project marks as read: the project's own activity, the same
 * things the overview shows. Everything else stays unread on purpose —
 * personal @-mentions (cleared by opening the item), admin work like join
 * requests and reports, and personal news (role changed, request answered).
 * An allowlist, so a new type is left alone until someone decides otherwise.
 */
export const PROJECT_ACTIVITY_NOTIFICATION_TYPES = [
  'group_member_joined',
  'group_member_left',
  'group_content_shared',
  'group_comment_added',
  'group_post_created',
  'group_chat_message',
] as const satisfies readonly NotificationType[];

/**
 * Sets `last_seen_at = now()` for an active member and marks this project's
 * unread activity notifications as read. Producers write `group_key = 'group:<id>'`
 * for bundled types and `metadata.groupId` for all of them (mentions carry no
 * group_key), so both are matched. `null`: not a member.
 */
export async function markGroupSeen(
  groupId: string,
  userId: string,
  postgres: Postgres = getPostgresInstance()
): Promise<{ last_seen_at: string } | null> {
  const row = (await postgres.queryOne(
    `UPDATE group_memberships SET last_seen_at = now()
      WHERE group_id = $1 AND user_id = $2 AND is_active IS NOT FALSE
      RETURNING last_seen_at`,
    [groupId, userId],
    { table: 'group_memberships' }
  )) as { last_seen_at: string | Date } | null;
  if (!row) return null;

  await postgres.exec(
    `UPDATE notifications SET is_read = TRUE, read_at = now()
      WHERE user_id = $1 AND is_read = FALSE
        AND (group_key = $2 OR metadata->>'groupId' = $3)
        AND type = ANY($4::text[])`,
    [userId, `group:${groupId}`, groupId, [...PROJECT_ACTIVITY_NOTIFICATION_TYPES]]
  );

  const at = row.last_seen_at;
  return { last_seen_at: at instanceof Date ? at.toISOString() : new Date(at).toISOString() };
}

export interface GroupViewPrefs {
  hidden_sidebar_cards: string[];
  widget_order: string[];
  start_view: string | null;
  show_chats_tab: boolean;
  main_widgets: string[];
}

/**
 * Writes the given preferences (absent = unchanged; `startView: null` resets).
 * `null`: not a member.
 */
export async function setGroupViewPrefs(
  groupId: string,
  userId: string,
  input: {
    hiddenSidebarCards?: string[] | undefined;
    widgetOrder?: string[] | undefined;
    startView?: ProjectView | null | undefined;
    showChatsTab?: boolean | undefined;
    mainWidgets?: string[] | undefined;
  },
  postgres: Postgres = getPostgresInstance()
): Promise<GroupViewPrefs | null> {
  const sets: string[] = [];
  const params: unknown[] = [groupId, userId];
  if (input.hiddenSidebarCards !== undefined) {
    params.push([...new Set(input.hiddenSidebarCards)]);
    sets.push(`hidden_sidebar_cards = $${params.length}::text[]`);
  }
  if (input.widgetOrder !== undefined) {
    params.push([...new Set(input.widgetOrder)]);
    sets.push(`widget_order = $${params.length}::text[]`);
  }
  if (input.startView !== undefined) {
    params.push(input.startView);
    sets.push(`start_view = $${params.length}`);
  }
  if (input.showChatsTab !== undefined) {
    params.push(input.showChatsTab);
    sets.push(`show_chats_tab = $${params.length}`);
  }
  if (input.mainWidgets !== undefined) {
    params.push([...new Set(input.mainWidgets)]);
    sets.push(`main_widgets = $${params.length}::text[]`);
  }
  // Nothing to change: still answer with the stored values.
  const assignment =
    sets.length > 0 ? sets.join(', ') : 'hidden_sidebar_cards = hidden_sidebar_cards';
  const row = (await postgres.queryOne(
    `UPDATE group_memberships SET ${assignment}
      WHERE group_id = $1 AND user_id = $2 AND is_active IS NOT FALSE
      RETURNING hidden_sidebar_cards, widget_order, start_view, show_chats_tab, main_widgets`,
    params,
    { table: 'group_memberships' }
  )) as GroupViewPrefs | null;
  return row
    ? {
        hidden_sidebar_cards: row.hidden_sidebar_cards ?? [],
        widget_order: row.widget_order ?? [],
        start_view: row.start_view ?? null,
        show_chats_tab: row.show_chats_tab === true,
        main_widgets: row.main_widgets ?? [],
      }
    : null;
}
