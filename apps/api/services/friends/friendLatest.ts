/** Was ein Friend zuletzt von sich aus schrieb, für seine Karte auf `/friends`. */
import {
  friendBriefingSchema,
  type FriendId,
  type FriendLatestResponse,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

interface LatestRow {
  day: string;
  tool_results: { briefing?: unknown } | null;
}

export async function loadFriendLatest(
  userId: string,
  friendId: FriendId,
  today: string
): Promise<FriendLatestResponse> {
  const db = getPostgresInstance();
  const [runs, messages] = await Promise.all([
    db.query(
      `SELECT outcome AS today,
              EXISTS(SELECT 1 FROM friend_hints h
                     WHERE h.user_id = r.user_id AND h.friend_id = r.friend_id AND h.day = r.day
                       AND h.outcome = 'posted' AND h.message_id IS NOT NULL) AS hinted
       FROM friend_runs r WHERE r.user_id = $1 AND r.friend_id = $2 AND r.day = $3`,
      [userId, friendId, today]
    ),
    db.query(
      `SELECT r.day::text AS day, m.tool_results
       FROM friend_runs r
       JOIN chat_messages m ON m.id = r.message_id
       JOIN chat_threads t ON t.id = m.thread_id AND t.deleted_at IS NULL
       WHERE r.user_id = $1 AND r.friend_id = $2 AND r.outcome = 'posted' AND t.user_id = $1
       ORDER BY r.day DESC LIMIT 1`,
      [userId, friendId]
    ),
  ]);
  const run = runs[0] as Pick<FriendLatestResponse, 'today' | 'hinted'> | undefined;
  const row = messages[0] as unknown as LatestRow | undefined;
  return {
    today: run?.today ?? null,
    ...(run?.hinted && { hinted: true }),
    latest: row
      ? {
          day: row.day,
          briefing: friendBriefingSchema.safeParse(row.tool_results?.briefing).data ?? null,
        }
      : null,
  };
}
