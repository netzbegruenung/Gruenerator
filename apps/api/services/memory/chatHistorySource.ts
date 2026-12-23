/**
 * „Aus meinen Chats" — the material for the memory import from the person's
 * own chats. Read-only: the preview in `memoryImport` sends it to a model,
 * and only what the person picks there is saved.
 *
 * What is read, and why it is so little:
 *  - only the person's own private, living chats without a project: never
 *    temporary, trashed, friend, doc or shared chats (link, project share,
 *    permissions, public) — project knowledge must not leave its project,
 *    and a shared chat may carry what others typed into it;
 *  - only the messages the person typed (`m.user_id` is the person: a chat
 *    that was shared and is private again still holds what others wrote),
 *    through the same gate as
 *    „Von selbst merken" (`reviewableText`): pasted material, attachments
 *    and answers never reach the model;
 *  - in a kept „Temporärer Chat" (`kept_at`) only what came after „Chat
 *    behalten": the rest was written under the promise "ohne Gedächtnis".
 *    A copy of such a chat carries `kept_at` along with the old messages.
 *
 * The share conditions mirror the `shared` flag in
 * `routes/chat/threadsContractRouter.ts`; a new way to share a chat belongs
 * in both places.
 */
import { MEMORY_IMPORT_TEXT_MAX_CHARS } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';

import { reviewableText } from './memoryReview.js';
import { normalizeMemoryText } from './memoryStore.js';

export const CHAT_HISTORY_MAX_THREADS = 50;
/** One long chat must not fill the whole budget. */
export const CHAT_HISTORY_MAX_CHARS_PER_THREAD = 2_000;

export interface TypedMessageRow {
  thread_id: string;
  content: string | null;
  created_at: Date;
}

export interface ChatHistoryMaterial {
  text: string | null;
  threadsRead: number;
}

const SEPARATOR = '\n\n---\n\n';
const PREFIX = 'Nachricht der Person:\n';

/** Newest first. Only the person's messages from private, living, unfiled chats. */
export async function fetchRecentTypedMessages(userId: string): Promise<TypedMessageRow[]> {
  return (await getPostgresInstance().query(
    `WITH recent AS (
       SELECT t.id, t.kept_at
         FROM chat_threads t
        WHERE t.user_id = $1
          AND t.deleted_at IS NULL
          AND t.is_temporary = false
          AND t.group_id IS NULL
          AND t.friend_id IS NULL
          AND t.doc_id IS NULL AND t.site_id IS NULL
          AND COALESCE(t.thread_type, 'chat') = 'chat'
          AND COALESCE(t.share_mode, 'private') = 'private'
          AND COALESCE(t.is_public, false) = false
          AND COALESCE(t.permissions, '{}'::jsonb) = '{}'::jsonb
          AND NOT EXISTS (
            SELECT 1 FROM group_content_shares gcs
             WHERE gcs.content_type = 'chat_threads' AND gcs.content_id = t.id::text
          )
          AND EXISTS (
            SELECT 1 FROM chat_messages um WHERE um.thread_id = t.id AND um.role = 'user'
               AND (t.kept_at IS NULL OR um.created_at > t.kept_at)
          )
        ORDER BY t.updated_at DESC NULLS LAST
        LIMIT 50
     )
     SELECT m.thread_id, m.content, m.created_at
       FROM chat_messages m
       JOIN recent r ON r.id = m.thread_id
      WHERE m.role = 'user' AND m.user_id = $1 AND m.status = 'complete'
        AND (r.kept_at IS NULL OR m.created_at > r.kept_at)
      ORDER BY m.created_at DESC
      LIMIT 3000`,
    [userId]
  )) as TypedMessageRow[];
}

/** Pure: filter, dedupe, cap per thread and in total. Rows come newest first. */
export function buildChatHistoryMaterial(rows: readonly TypedMessageRow[]): ChatHistoryMaterial {
  const seen = new Set<string>();
  const perThread = new Map<string, number>();
  const blocks: string[] = [];
  let total = 0;
  for (const row of rows) {
    const typed = reviewableText(row.content ?? '');
    if (!typed) continue;
    const key = normalizeMemoryText(typed);
    if (seen.has(key)) continue;
    const used = perThread.get(row.thread_id) ?? 0;
    if (used + typed.length > CHAT_HISTORY_MAX_CHARS_PER_THREAD) continue;
    const block = PREFIX + typed;
    const added = block.length + (blocks.length > 0 ? SEPARATOR.length : 0);
    if (total + added > MEMORY_IMPORT_TEXT_MAX_CHARS) break;
    seen.add(key);
    perThread.set(row.thread_id, used + typed.length);
    blocks.push(block);
    total += added;
  }
  if (blocks.length === 0) return { text: null, threadsRead: 0 };
  return { text: blocks.join(SEPARATOR), threadsRead: perThread.size };
}

/** The Gedächtnis switch, read from the profile: the session copy may lag by
 *  minutes, and this path sends chat text to a model. Missing row = off. */
export async function isMemoryEnabled(userId: string): Promise<boolean> {
  const rows = (await getPostgresInstance().query(
    `SELECT memory_enabled FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{ memory_enabled: boolean | null }>;
  const row = rows[0];
  return row != null && row.memory_enabled !== false;
}

export async function collectChatHistory(userId: string): Promise<ChatHistoryMaterial> {
  return buildChatHistoryMaterial(await fetchRecentTypedMessages(userId));
}
