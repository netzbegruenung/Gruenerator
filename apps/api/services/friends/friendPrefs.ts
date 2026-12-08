/**
 * „Meldet sich von selbst": ob die proaktiven Läufe eines Friends für eine
 * Person laufen. Fehlt die Zeile in `friend_prefs`, läuft er. Abschalten kann
 * die Person (`user`) oder die Fehlerbremse nach wiederholten Fehlschlägen
 * (`failures`); einschalten nur die Person.
 */
import {
  type FriendId,
  type FriendPausedReason,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

const ON: FriendSettingsResponse = { proactive: true, pausedReason: null };

export async function getFriendPrefs(
  userId: string,
  friendIds: readonly FriendId[]
): Promise<Map<FriendId, FriendSettingsResponse>> {
  const rows = (await getPostgresInstance().query(
    `SELECT friend_id, proactive, paused_reason FROM friend_prefs
     WHERE user_id = $1 AND friend_id = ANY($2::text[])`,
    [userId, friendIds]
  )) as Array<{
    friend_id: FriendId;
    proactive: boolean;
    paused_reason: FriendPausedReason | null;
  }>;
  const byId = new Map(friendIds.map((id) => [id, ON]));
  for (const r of rows) {
    byId.set(r.friend_id, {
      proactive: r.proactive,
      pausedReason: r.proactive ? null : r.paused_reason,
    });
  }
  return byId;
}

export async function setFriendProactive(
  userId: string,
  friendId: FriendId,
  proactive: boolean,
  reason: FriendPausedReason = 'user'
): Promise<FriendSettingsResponse> {
  const pausedReason = proactive ? null : reason;
  await getPostgresInstance().query(
    `INSERT INTO friend_prefs (user_id, friend_id, proactive, paused_reason, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (user_id, friend_id) DO UPDATE
       SET proactive = EXCLUDED.proactive, paused_reason = EXCLUDED.paused_reason, updated_at = NOW()`,
    [userId, friendId, proactive, pausedReason]
  );
  return { proactive, pausedReason };
}
