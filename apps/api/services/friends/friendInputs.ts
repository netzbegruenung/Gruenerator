/** Eingaben, die jeder Friend für seinen Lauf lesen kann: Chat-Ende und Gedächtnis. */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { numberMemories, renderMemoryLines } from '../memory/memoryPrompt.js';
import { loadTurnMemories } from '../memory/memoryRetrieval.js';

const THREAD_TAIL = 8;
const THREAD_MESSAGE_MAX = 600;

/** `ownContent`: eine frühere Nachricht des Friends mit `kind = 'eigenes'`. */
export type ThreadTail = Array<{ role: string; content: string; ownContent?: boolean }>;

export async function loadThreadTail(threadId: string): Promise<{
  tail: ThreadTail;
  lastMessageId: string | null;
}> {
  const rows = (await getPostgresInstance().query(
    `SELECT m.id, m.role, m.content,
            EXISTS (SELECT 1 FROM friend_runs r
                     WHERE r.message_id = m.id AND r.kind = 'eigenes') AS own_content
     FROM chat_messages m
     WHERE m.thread_id = $1 AND m.content IS NOT NULL
     ORDER BY m.created_at DESC LIMIT ${THREAD_TAIL}`,
    [threadId]
  )) as Array<{ id: string; role: string; content: string; own_content: boolean }>;
  return {
    tail: rows.reverse().map((r) => ({
      role: r.role,
      content: r.content.slice(0, THREAD_MESSAGE_MAX),
      ownContent: r.own_content,
    })),
    lastMessageId: rows.length > 0 ? (rows[rows.length - 1]?.id ?? null) : null,
  };
}

export async function loadMemoryLines(
  userId: string,
  topic: string,
  groupId: string | null
): Promise<string> {
  const rows = (await getPostgresInstance().query(
    `SELECT memory_enabled FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{ memory_enabled: boolean | null }>;
  if (rows[0]?.memory_enabled === false) return '';
  const turn = await loadTurnMemories(userId, topic, { groupId });
  return renderMemoryLines(numberMemories(turn));
}
