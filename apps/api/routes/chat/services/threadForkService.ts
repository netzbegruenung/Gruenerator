/**
 * Copy a chat into a new thread of the caller: „In eigenem Chat fortsetzen" on
 * a shared chat, „Ab hier neuer Chat" on an answer.
 *
 * What a copy takes along, per field:
 *  - Always: role, author, content, tool_calls, tool_results and created_at of
 *    every message up to the anchor. `status` becomes 'complete' (a copied
 *    'streaming' row is just an interrupted turn's text). `chat_messages` is
 *    linear: editing and regenerating DELETE the replaced rows, so created_at
 *    order is the conversation the person sees.
 *  - `kept_at`: the copied messages keep their old created_at, so what was
 *    written in a „Temporärer Chat" stays out of the memory in the copy too.
 *  - Own chat only: the attachments up to the anchor, the project (only while
 *    the person is an active member and it is not archived; never the system
 *    project) and what the person set for the chat (own instructions, tools,
 *    role, notebook).
 *  - Never: compaction state and tags (built anew), shares, and the pinned
 *    references to cloud files, notebook sources and mentions plus the last
 *    tool (they describe the END of the original, not the anchor).
 *
 * Copied attachments share their Qdrant chunks (`document_id`) with the
 * original; `attachmentPersistenceService` keeps the chunks while any other
 * live chat uses them.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService.js';

import { insertThreadWithSlugRetry } from './threadPersistenceService.js';

export interface ForkThreadParams {
  sourceThreadId: string;
  userId: string;
  /** The caller owns the source: attachments, project and settings come along. */
  ownChat: boolean;
  title: string;
  /** Last message to copy; null = the whole chat. Must belong to the source. */
  upToMessageId: string | null;
}

export interface ForkedThread {
  id: string;
  slug_suffix: string | null;
  title: string | null;
}

/**
 * One atomic statement. `FOR SHARE` on the source thread and its attachments
 * makes a concurrent trash, purge or attachment delete wait, so its "does
 * another chat use these chunks" check sees the copy.
 *
 * @returns null when the source is gone, or the anchor is not in it.
 */
export async function forkThread(params: ForkThreadParams): Promise<ForkedThread | null> {
  const { sourceThreadId, userId, ownChat, title, upToMessageId } = params;
  const rows = (await insertThreadWithSlugRetry((slugSuffix) =>
    getPostgresInstance().query(
      `WITH source AS MATERIALIZED (
         SELECT t.* FROM chat_threads t
          WHERE t.id = $1::uuid AND t.deleted_at IS NULL
            AND t.is_temporary = false AND t.friend_id IS NULL
            AND ($6::uuid IS NULL OR EXISTS (
              SELECT 1 FROM chat_messages a WHERE a.id = $6::uuid AND a.thread_id = t.id
            ))
          FOR SHARE OF t
       ), bounds AS (
         SELECT anchor.created_at AS last_at,
                (SELECT MIN(n.created_at) FROM chat_messages n
                  WHERE n.thread_id = anchor.thread_id AND n.created_at > anchor.created_at
                ) AS next_at
           FROM chat_messages anchor
          WHERE anchor.id = $6::uuid
       ), new_thread AS (
         INSERT INTO chat_threads
           (user_id, agent_id, title, thread_type, slug_suffix, created_via, kept_at, group_id,
            custom_system_prompt, custom_enabled_tools, role_ref,
            notebook_collection_id, notebook_collection_ids, holds_private_content)
         SELECT $2::uuid, s.agent_id, $3, COALESCE(s.thread_type, 'chat'), $4, 'copy', s.kept_at,
                CASE WHEN $5::boolean THEN (
                  SELECT g.id FROM groups g
                    JOIN group_memberships gm ON gm.group_id = g.id
                     AND gm.user_id = $2::uuid AND gm.is_active = TRUE
                   WHERE g.id = s.group_id AND g.deleted_at IS NULL AND g.archived_at IS NULL
                     AND COALESCE(g.is_active, TRUE) = TRUE
                     AND COALESCE(g.is_system, FALSE) = FALSE
                ) END,
                CASE WHEN $5::boolean THEN s.custom_system_prompt END,
                CASE WHEN $5::boolean THEN s.custom_enabled_tools END,
                CASE WHEN $5::boolean THEN s.role_ref END,
                CASE WHEN $5::boolean THEN s.notebook_collection_id END,
                CASE WHEN $5::boolean THEN s.notebook_collection_ids END,
                s.holds_private_content
           FROM source s
         RETURNING id, slug_suffix, title
       ), picked AS MATERIALIZED (
         SELECT cm.id AS old_id, gen_random_uuid() AS new_id, nt.id AS thread_id
           FROM chat_messages cm CROSS JOIN new_thread nt
          WHERE cm.thread_id = $1::uuid
            AND ($6::uuid IS NULL OR cm.created_at <= (SELECT last_at FROM bounds))
       ), copied AS (
         INSERT INTO chat_messages
           (id, thread_id, role, user_id, content, tool_calls, tool_results, status, created_at)
         SELECT p.new_id, p.thread_id, cm.role, cm.user_id, cm.content, cm.tool_calls,
                cm.tool_results, 'complete', cm.created_at
           FROM picked p JOIN chat_messages cm ON cm.id = p.old_id
       ), files AS MATERIALIZED (
         SELECT a.* FROM chat_thread_attachments a
          WHERE $5::boolean AND a.thread_id = $1::uuid
          FOR SHARE OF a
       ), copied_files AS (
         INSERT INTO chat_thread_attachments
           (thread_id, message_id, user_id, name, mime_type, size_bytes, is_image, page_count,
            extracted_text, summary, file_data, pdf_fillable, document_id, content_hash, created_at)
         SELECT nt.id, p.new_id, f.user_id, f.name, f.mime_type, f.size_bytes, f.is_image,
                f.page_count, f.extracted_text, f.summary, f.file_data, f.pdf_fillable,
                f.document_id, f.content_hash, f.created_at
           FROM files f CROSS JOIN new_thread nt
           LEFT JOIN picked p ON p.old_id = f.message_id
          -- A file without a message belongs to the turn it was stored in,
          -- which can be a moment after the answer.
          WHERE p.new_id IS NOT NULL
             OR (f.message_id IS NULL AND ($6::uuid IS NULL
                 OR f.created_at < COALESCE((SELECT next_at FROM bounds), 'infinity')))
       )
       SELECT id, slug_suffix, title FROM new_thread`,
      [sourceThreadId, userId, title, slugSuffix, ownChat, upToMessageId]
    )
  )) as ForkedThread[];
  return rows[0] ?? null;
}
