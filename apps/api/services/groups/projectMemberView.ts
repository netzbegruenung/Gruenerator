/**
 * Per-member project view: when the person last looked at the project, which
 * sidebar cards they hid and which view the project opens with
 * (`group_memberships.last_seen_at | hidden_sidebar_cards | start_view`).
 * Own membership only; no admin rights involved.
 */
import { type ProjectOverviewLayout, type ProjectView } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

type Postgres = Pick<ReturnType<typeof getPostgresInstance>, 'queryOne' | 'exec'>;

/**
 * Personal @-mentions (and @alle) stay unread when the project is opened: they
 * are addressed to the person and are cleared by opening the item itself.
 */
export const MENTION_NOTIFICATION_TYPES = ['group_user_mentioned', 'group_mention_all'] as const;

/**
 * Sets `last_seen_at = now()` for an active member and marks this project's
 * other unread notifications as read. Producers write `group_key = 'group:<id>'`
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
        AND type <> ALL($4::text[])`,
    [userId, `group:${groupId}`, groupId, [...MENTION_NOTIFICATION_TYPES]]
  );

  const at = row.last_seen_at;
  return { last_seen_at: at instanceof Date ? at.toISOString() : new Date(at).toISOString() };
}

export interface GroupViewPrefs {
  hidden_sidebar_cards: string[];
  widget_order: string[];
  start_view: string | null;
  overview_layout: string | null;
  show_chats_tab: boolean;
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
    overviewLayout?: ProjectOverviewLayout | undefined;
    showChatsTab?: boolean | undefined;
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
  if (input.overviewLayout !== undefined) {
    // 'karten' is the default: store it as NULL so a later default change reaches everyone.
    params.push(input.overviewLayout === 'karten' ? null : input.overviewLayout);
    sets.push(`overview_layout = $${params.length}`);
  }
  if (input.showChatsTab !== undefined) {
    params.push(input.showChatsTab);
    sets.push(`show_chats_tab = $${params.length}`);
  }
  // Nothing to change: still answer with the stored values.
  const assignment =
    sets.length > 0 ? sets.join(', ') : 'hidden_sidebar_cards = hidden_sidebar_cards';
  const row = (await postgres.queryOne(
    `UPDATE group_memberships SET ${assignment}
      WHERE group_id = $1 AND user_id = $2 AND is_active IS NOT FALSE
      RETURNING hidden_sidebar_cards, widget_order, start_view, overview_layout, show_chats_tab`,
    params,
    { table: 'group_memberships' }
  )) as GroupViewPrefs | null;
  return row
    ? {
        hidden_sidebar_cards: row.hidden_sidebar_cards ?? [],
        widget_order: row.widget_order ?? [],
        start_view: row.start_view ?? null,
        overview_layout: row.overview_layout ?? null,
        show_chats_tab: row.show_chats_tab === true,
      }
    : null;
}
