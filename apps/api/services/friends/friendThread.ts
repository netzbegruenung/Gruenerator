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
import {
  getFriend,
  getSystemAgent,
  isFriendAgentId,
  type FriendDefinition,
} from '@gruenerator/shared/agents';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

import { canUseFriend, type FriendUser } from './friendAccess.js';
import { getFriendPrefs } from './friendPrefs.js';
import { friendIsOn } from './friendRhythm.js';

export { FRIEND_PROACTIVE_INTENT };

const log = createLogger('friends:thread');

const DEFAULT_AGENT = 'gruenerator-universal';

/** Steht nur da, solange Groalas Tagesbriefing aus ist. */
const BRIEFING_OFFER =
  'Wenn du magst, schreibe ich dir morgens ein Tagesbriefing: was auf deinen Boards fällig ist und was gerade los ist. Sag einfach „Schalte das Tagesbriefing ein“ oder schalte es in den Einstellungen unter „Friends“ ein.';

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

async function greetingOf(userId: string, friendId: FriendId): Promise<string> {
  const friend = getFriend(friendId);
  const greeting =
    getSystemAgent(friend.agentId)?.openingMessage ??
    `Hi! Ich bin ${friend.title}, dein ${friend.subtitle}.`;
  if (friendId !== 'assistenz' || (await getFriendPrefs(userId, friendId)).proactive) {
    return greeting;
  }
  return `${greeting}\n\n${BRIEFING_OFFER}`;
}

export async function ensureFriendThread(
  userId: string,
  friendId: FriendId
): Promise<FriendThread> {
  const existing = await findFriendThread(userId, friendId);
  if (existing) return existing;

  const friend = getFriend(friendId);
  const greeting = await greetingOf(userId, friendId);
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
          [thread.id, greeting, JSON.stringify({ intent: 'friend_greeting', friendId })]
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
            m.tool_results->>'intent' AS last_intent, m.created_at AS last_at,
            EXISTS (SELECT 1 FROM friend_runs r
                    WHERE r.user_id = t.user_id AND r.friend_id = t.friend_id
                      AND r.message_id = m.id AND r.opened_at IS NOT NULL)
            OR EXISTS (SELECT 1 FROM friend_hints h
                    WHERE h.user_id = t.user_id AND h.friend_id = t.friend_id
                      AND h.message_id = m.id AND h.opened_at IS NOT NULL) AS opened
     FROM chat_threads t
     LEFT JOIN LATERAL (
       SELECT id, tool_results, created_at FROM chat_messages
       WHERE thread_id = t.id ORDER BY created_at DESC LIMIT 1
     ) m ON true
     WHERE t.user_id = $1 AND t.friend_id IS NOT NULL AND t.deleted_at IS NULL`,
    [userId]
  )) as Array<
    ThreadRow & {
      friend_id: string;
      last_intent: string | null;
      last_at: Date | string | null;
      opened: boolean;
    }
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
      // "Unread" = the friend wrote on its own and the person has neither opened
      // the chat nor answered since.
      unread: row?.last_intent === FRIEND_PROACTIVE_INTENT && !row.opened,
      lastMessageAt: lastAt,
      proactive: friendIsOn(id, prefs.get(id)?.proactive ?? true, row !== undefined),
      pausedReason: prefs.get(id)?.pausedReason ?? null,
    };
  });
}

async function friendOfThread(threadId: string): Promise<FriendId | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT friend_id FROM chat_threads WHERE id = $1 AND deleted_at IS NULL`,
    [threadId]
  )) as Array<{ friend_id: string | null }>;
  const parsed = friendIdSchema.safeParse(rows[0]?.friend_id);
  return parsed.success ? parsed.data : null;
}

/**
 * Who answers a turn. The body's `agentId` is otherwise authoritative; a friend
 * thread pins its agent so the friend's persona and tools stay on whatever the
 * client sends. A friend agent the person may not use, or one sent outside its
 * own thread, becomes the default agent. `threadId` is `null` for a new thread.
 */
export async function resolveFriendTurn({
  threadId,
  requestedAgentId,
  user,
}: {
  threadId: string | null;
  requestedAgentId: string | null;
  user: FriendUser;
}): Promise<{ friend: FriendDefinition | null; agentId: string | null }> {
  const fallback = {
    friend: null,
    agentId: isFriendAgentId(requestedAgentId) ? DEFAULT_AGENT : requestedAgentId,
  };
  if (!threadId) return fallback;
  try {
    const friendId = await friendOfThread(threadId);
    if (!friendId) return fallback;
    if (!(await canUseFriend(user, friendId))) return { friend: null, agentId: DEFAULT_AGENT };
    const friend = getFriend(friendId);
    return { friend, agentId: friend.agentId };
  } catch (err) {
    log.warn(`Could not read the friend of the thread: ${(err as Error).message}`);
    return fallback;
  }
}
