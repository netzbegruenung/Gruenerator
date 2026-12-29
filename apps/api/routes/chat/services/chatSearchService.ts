/**
 * Chat Search Service
 *
 * Searches past chat conversations by message content and thread title.
 * Used both by the search node (for agent context) and the REST API (for frontend search).
 */

import { sanitizeMentionTokens } from '@gruenerator/shared/utils';

import { CURRENT_PRODUCT } from '../../../config/product.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { ownsThreadSql, teamChatMemberSql } from '../../../services/groups/projectThreadScope.js';
import { createLogger } from '../../../utils/logger.js';
import { likeContainsPattern } from '../../../utils/sqlLike.js';
import { toIsoString } from '../../../utils/toIsoString.js';

import type { ChatSearchResult } from '../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('ChatSearchService');

const SNIPPET_CONTEXT_CHARS = 100;

export interface ChatSearchOptions {
  threadType?: 'chat' | 'search' | 'notebook';
  limit?: number;
  excludeThreadId?: string;
  startDate?: Date;
  endDate?: Date;
  /** Filter to threads carrying at least one of these tags. */
  tags?: string[];
  /** Space scope: restrict to this set of thread ids (a space's chats). */
  threadIds?: string[];
  /**
   * Restrict to threads the user owns or was explicitly shared. Without it,
   * every `is_public` thread in the system matches — right for agent context
   * and the in-chat search, wrong for a personal "my content" search.
   */
  ownedOnly?: boolean;
  /**
   * Include archived threads. Off by default so the agent's recall, the ⌘K
   * palette and the REST endpoint keep excluding them — only the sidebar
   * search, which marks a hit as archived, asks for them. Note that this is
   * one of several places the archive filter is spelled: `pastChatRecallService`
   * re-applies it when it hydrates semantic hits, so flipping this alone does
   * not make archived threads reachable through recall.
   */
  includeArchived?: boolean;
  /**
   * Find messages that contain every word of the query in any order (message or
   * thread title), exact phrases first (#6907). Off for past-chat recall, which
   * passes whole sentences and has its own semantic half.
   */
  matchAllWords?: boolean;
}

/** Each word costs two ILIKE scans per message. */
const MAX_SEARCH_WORDS = 8;

/**
 * Extract a snippet around the first match in text: the first of `terms` that
 * occurs, so the caller lists the whole phrase before its words.
 */
function extractSnippet(text: string, terms: string[]): string {
  const lowerText = text.toLowerCase();
  const found = terms.find((term) => lowerText.includes(term.toLowerCase())) ?? '';
  const idx = found ? lowerText.indexOf(found.toLowerCase()) : -1;

  if (idx === -1) {
    return (
      text.slice(0, SNIPPET_CONTEXT_CHARS * 2) +
      (text.length > SNIPPET_CONTEXT_CHARS * 2 ? '...' : '')
    );
  }

  const start = Math.max(0, idx - SNIPPET_CONTEXT_CHARS);
  const end = Math.min(text.length, idx + found.length + SNIPPET_CONTEXT_CHARS);
  let snippet = text.slice(start, end);

  if (start > 0) snippet = '...' + snippet;
  if (end < text.length) snippet = snippet + '...';

  return snippet;
}

/**
 * Search chat history for a user.
 *
 * Searches both thread titles and message content using ILIKE.
 * Results are ordered by match recency (exact phrases first with
 * `matchAllWords`) and limited.
 */
export async function searchChatHistory(
  userId: string,
  query: string,
  options: ChatSearchOptions = {}
): Promise<ChatSearchResult[]> {
  const {
    threadType,
    limit = 5,
    excludeThreadId,
    startDate,
    endDate,
    tags,
    threadIds,
    ownedOnly = false,
    includeArchived = false,
    matchAllWords = false,
  } = options;
  const db = getPostgresInstance();

  const params: unknown[] = [userId];
  let paramIdx = 2;

  // Text match is optional: a tag-only search (empty query) must NOT be gated by
  // a content/title predicate, or threads whose only messages have NULL content
  // and no title would be silently excluded despite matching the tag.
  let textClause = '';
  let phraseMatch = 'false';
  const phrase = query.trim();
  const words = matchAllWords ? [...new Set(phrase.split(/\s+/))].slice(0, MAX_SEARCH_WORDS) : [];
  if (phrase.length > 0) {
    const contains = (text: string): string => {
      params.push(likeContainsPattern(text));
      const param = `$${paramIdx++}`;
      return `(m.content ILIKE ${param} OR t.title ILIKE ${param})`;
    };
    if (words.length > 1) {
      textClause = `AND ${words.map(contains).join(' AND ')}`;
      // COALESCE, because a NULL title makes the OR NULL, and NULL sorts first.
      phraseMatch = `COALESCE(${contains(phrase)}, false)`;
    } else {
      textClause = `AND ${contains(phrase)}`;
    }
  }

  let threadTypeClause = '';
  if (threadType) {
    threadTypeClause = `AND COALESCE(t.thread_type, 'chat') = $${paramIdx}`;
    params.push(threadType);
    paramIdx++;
  }

  let excludeClause = '';
  if (excludeThreadId) {
    excludeClause = `AND t.id != $${paramIdx}::uuid`;
    params.push(excludeThreadId);
    paramIdx++;
  }

  let dateFromClause = '';
  if (startDate) {
    dateFromClause = `AND m.created_at >= $${paramIdx}`;
    params.push(startDate.toISOString());
    paramIdx++;
  }

  let dateToClause = '';
  if (endDate) {
    dateToClause = `AND m.created_at <= $${paramIdx}`;
    params.push(endDate.toISOString());
    paramIdx++;
  }

  let tagsClause = '';
  if (tags && tags.length > 0) {
    // jsonb ?| text[] — thread's tags array overlaps any of the requested tags.
    tagsClause = `AND t.tags ?| $${paramIdx}::text[]`;
    params.push(tags);
    paramIdx++;
  }

  let spaceScopeClause = '';
  if (threadIds && threadIds.length > 0) {
    // Space scope: restrict to a specific set of thread ids.
    spaceScopeClause = `AND t.id = ANY($${paramIdx}::uuid[])`;
    params.push(threadIds);
    paramIdx++;
  }

  params.push(limit);
  const limitParam = `$${paramIdx}`;

  // One row per thread and the ranking in SQL: a long thread whose title matches
  // would otherwise fill the LIMIT with its own messages.
  const sql = `
    SELECT * FROM (
    SELECT DISTINCT ON (t.id)
      t.id AS thread_id,
      t.title AS thread_title,
      t.agent_id,
      t.slug_suffix AS thread_slug_suffix,
      t.updated_at AS thread_updated_at,
      COALESCE(t.status, 'regular') AS thread_status,
      m.content AS message_content,
      m.role AS message_role,
      m.created_at AS matched_at,
      ${phraseMatch} AS phrase_match
    FROM chat_messages m
    INNER JOIN chat_threads t ON t.id = m.thread_id
    WHERE t.deleted_at IS NULL AND t.is_temporary = false AND (
      ${ownsThreadSql('t', '$1')}
      OR t.permissions ? $1::text
      ${threadIds && threadIds.length > 0 ? `OR ${teamChatMemberSql('t', '$1')}` : ''}
      ${ownedOnly || !CURRENT_PRODUCT.publicContent ? '' : 'OR t.is_public = true'}
    )
    AND m.role IN ('user', 'assistant')
    ${textClause}
    ${includeArchived ? '' : "AND COALESCE(t.status, 'regular') = 'regular'"}
    ${threadTypeClause}
    ${excludeClause}
    ${dateFromClause}
    ${dateToClause}
    ${tagsClause}
    ${spaceScopeClause}
    ORDER BY t.id, phrase_match DESC, m.created_at DESC
    ) hits
    ORDER BY phrase_match DESC, matched_at DESC
    LIMIT ${limitParam}
  `;

  try {
    // node-postgres hands back `Date` for timestamptz columns.
    interface ChatSearchRow {
      thread_id: string;
      thread_title: string | null;
      agent_id: string;
      thread_slug_suffix: string | null;
      thread_updated_at: Date | string;
      thread_status: string;
      message_content: string | null;
      message_role: string;
      matched_at: Date | string;
    }
    const rows = (await db.query(sql, params)) as ChatSearchRow[];

    const results: ChatSearchResult[] = [];

    for (const row of rows) {
      results.push({
        threadId: row.thread_id,
        threadTitle: row.thread_title,
        threadSlugSuffix: row.thread_slug_suffix,
        agentId: row.agent_id,
        // Persisted content carries durable mention tokens — show the label form.
        snippet: extractSnippet(
          sanitizeMentionTokens(row.message_content || row.thread_title || '', 'label'),
          [phrase, ...words]
        ),
        messageRole: row.message_role as 'user' | 'assistant',
        matchedAt: toIsoString(row.matched_at),
        threadUpdatedAt: toIsoString(row.thread_updated_at),
        // Narrowed rather than cast: the column is a VARCHAR with no CHECK
        // constraint, so anything other than 'archived' reads as 'regular'.
        threadStatus: row.thread_status === 'archived' ? 'archived' : 'regular',
      });
    }

    log.info(`[ChatSearch] Found ${results.length} threads for "${query}" (user: ${userId})`);
    return results;
  } catch (err) {
    // Rethrow: swallowing this turned a DB outage into HTTP 200 with zero
    // results, so the search UI said "keine Treffer". The controller already
    // maps a throw to 500, which the client can tell apart from an empty set.
    log.error(`[ChatSearch] Search failed for "${query}":`, err);
    throw err;
  }
}
