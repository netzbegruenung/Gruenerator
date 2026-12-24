/**
 * Der eine Thread einer Person mit einem Friend.
 *
 * Er entsteht beim ersten Öffnen samt Begrüßung in EINER Transaktion: einen
 * Thread ohne Nachricht räumt der Sidebar-Reaper als leer ab (dieselbe Falle
 * wie beim Tagesbriefing). Der partielle Unique-Index
 * `uq_chat_threads_user_friend` macht das Anlegen idempotent — wer das Rennen
 * verliert (zweiter Tab), liest den Thread des Gewinners.
 */
import {
  FRIEND_PROACTIVE_INTENT,
  friendIdSchema,
  type FriendId,
  type FriendSummary,
} from '@gruenerator/contracts';
import { getFriend, getSystemAgent } from '@gruenerator/shared/agents';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

import { getFriendPrefs } from './friendPrefs.js';

export { FRIEND_PROACTIVE_INTENT };

export interface FriendThread {
  threadId: string;
  slugSuffix: string;
  threadTitle: string;
}

interface ThreadRow {
  id: string;
  slug_suffix: string;
  title: string;
}

export async function findFriendThread(
  userId: string,
  friendId: FriendId
): Promise<FriendThread | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT id, slug_suffix, title FROM chat_threads
     WHERE user_id = $1 AND friend_id = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [userId, friendId]
  )) as ThreadRow[];
  const row = rows[0];
  return row ? { threadId: row.id, slugSuffix: row.slug_suffix, threadTitle: row.title } : null;
}

function greetingOf(friendId: FriendId): string {
  const friend = getFriend(friendId);
  return (
    getSystemAgent(friend.agentId)?.openingMessage ??
    `Hi! Ich bin ${friend.title}, dein ${friend.subtitle}.`
  );
}

export async function ensureFriendThread(
  userId: string,
  friendId: FriendId
): Promise<FriendThread> {
  const existing = await findFriendThread(userId, friendId);
  if (existing) return existing;

  const friend = getFriend(friendId);
  const db = getPostgresInstance();
  const created = await db.transaction(async (client) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await client.query('SAVEPOINT friend_thread');
      try {
        const result = await client.query(
          `INSERT INTO chat_threads (user_id, agent_id, title, thread_type, slug_suffix, friend_id, created_via)
           VALUES ($1, $2, $3, 'chat', $4, $5, 'job')
           RETURNING id, slug_suffix, title`,
          [userId, friend.agentId, friend.title, generateSlugSuffix(), friendId]
        );
        const thread = result.rows[0] as ThreadRow;
        await client.query(
          `INSERT INTO chat_messages (thread_id, role, content, tool_results, user_id)
           VALUES ($1, 'assistant', $2, $3, NULL)`,
          [thread.id, greetingOf(friendId), JSON.stringify({ intent: 'friend_greeting', friendId })]
        );
        return thread;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT friend_thread');
        if ((error as { code?: string; constraint?: string }).code !== '23505') throw error;
        // Lost the race against another tab: the unique index, not the slug.
        if ((error as { constraint?: string }).constraint === 'uq_chat_threads_user_friend') {
          return null;
        }
      }
    }
    throw new Error('No free slug suffix for the friend thread');
  });
  if (created) {
    return { threadId: created.id, slugSuffix: created.slug_suffix, threadTitle: created.title };
  }
  const winner = await findFriendThread(userId, friendId);
  if (!winner) throw new Error('Friend thread vanished after a unique conflict');
  return winner;
}

export async function listFriendSummaries(
  userId: string,
  friendIds: readonly FriendId[]
): Promise<FriendSummary[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT t.id, t.slug_suffix, t.title, t.friend_id,
            m.tool_results->>'intent' AS last_intent, m.created_at AS last_at
     FROM chat_threads t
     LEFT JOIN LATERAL (
       SELECT tool_results, created_at FROM chat_messages
       WHERE thread_id = t.id ORDER BY created_at DESC LIMIT 1
     ) m ON true
     WHERE t.user_id = $1 AND t.friend_id IS NOT NULL AND t.deleted_at IS NULL`,
    [userId]
  )) as Array<
    ThreadRow & { friend_id: string; last_intent: string | null; last_at: Date | string | null }
  >;
  const byFriend = new Map(rows.map((r) => [r.friend_id, r]));
  const prefs = new Map(
    await Promise.all(friendIds.map(async (id) => [id, await getFriendPrefs(userId, id)] as const))
  );
  return friendIds.map((id) => {
    const row = byFriend.get(id);
    const lastAt = row?.last_at ? new Date(row.last_at).toISOString() : null;
    return {
      id,
      threadId: row?.id ?? null,
      slugSuffix: row?.slug_suffix ?? null,
      threadTitle: row?.title ?? null,
      // "Unread" = the friend wrote on its own and the person has not answered
      // yet. There is no separate read marker: an answer is the acknowledgement.
      unread: row?.last_intent === FRIEND_PROACTIVE_INTENT,
      lastMessageAt: lastAt,
      proactive: prefs.get(id)?.proactive ?? true,
      pausedReason: prefs.get(id)?.pausedReason ?? null,
    };
  });
}

/**
 * The agent a turn in this thread must run as, if it is a friend thread. The
 * body's `agentId` is otherwise authoritative; a friend thread pins its agent so
 * the friend's persona and tools (`social_posts_lesen`) stay on whatever the
 * client sends.
 */
export async function friendAgentForThread(threadId: string): Promise<string | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT friend_id FROM chat_threads WHERE id = $1 AND deleted_at IS NULL`,
    [threadId]
  )) as Array<{ friend_id: string | null }>;
  const parsed = friendIdSchema.safeParse(rows[0]?.friend_id);
  return parsed.success ? getFriend(parsed.data).agentId : null;
}
