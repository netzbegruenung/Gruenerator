/**
 * Requests over the whole edition, for the platform story and "Dein Jahr".
 *
 * `user_usage_daily` only starts in August, so a request is counted from
 * what was stored anyway: a message a person wrote in the chat (`role =
 * 'user'`, attributed to the thread owner, the only `user_id` with an index
 * path) and a row in `generation_logs`, which the text generators wrote until
 * June 2026. Chat and generators never wrote both for one request. The
 * messages a copied chat brought along are not counted again
 * (`chat_message_is_copied`, migration zz_20261224_copied_chat_messages.sql).
 *
 * Every statement reads trashed threads ON PURPOSE — a message sent in a
 * thread that is now in the Papierkorb was still sent — and returns counts,
 * never content. The file is allowlisted in services/trash/trashReaders.vitest.ts.
 */
import { WRAPPED_EDITION, type WrappedChatTool, type WrappedFormat } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

/** `generation_logs.generation_type` → format; anything not listed is `other`. */
const GENERATOR_FORMATS: Readonly<Record<string, WrappedFormat>> = {
  social: 'social',
  universal: 'universal',
  antrag_simple: 'antrag',
  antrag: 'antrag',
  rede: 'rede',
  wahlprogramm: 'wahlprogramm',
  buergeranfragen: 'buergeranfragen',
  text_improver: 'text_improver',
  leichte_sprache: 'leichte_sprache',
  custom_generator: 'custom_generator',
  custom_prompt: 'custom_generator',
};

/** `chat_threads.thread_type` → format; unknown types count as plain chat. */
const THREAD_FORMATS: Readonly<Record<string, WrappedFormat>> = {
  chat: 'chat',
  notebook: 'notebook',
  search: 'search',
  eigener: 'eigener',
};

/** `source` is `t:<thread_type>` or `g:<generation_type>`. */
export function formatOf(source: string): WrappedFormat {
  if (source.startsWith('t:')) return THREAD_FORMATS[source.slice(2)] ?? 'chat';
  return GENERATOR_FORMATS[source.slice(2)] ?? 'other';
}

/**
 * Intent (`i:`) or tool name (`t:`) of a chat answer → what the chat did.
 * Anything not listed is plumbing (loading a recipe, reading an attachment,
 * a greeting) and not counted. Intents carry the early year, when sharepics,
 * images and searches were branches of the router; tool names carry the
 * agentic loop, which took over from summer on.
 */
const CHAT_TOOL_KEYS: Readonly<Record<string, WrappedChatTool>> = {
  'i:sharepic': 'sharepic',
  'i:sharepic_edit': 'sharepic',
  't:sharepic': 'sharepic',
  't:edit_sharepic': 'sharepic',
  't:edit_current_sharepic': 'sharepic',
  'i:image': 'bild',
  'i:image_edit': 'bild',
  't:image_generate': 'bild',
  't:generate_image': 'bild',
  't:image_edit': 'bild',
  'i:reel_edit': 'video',
  'i:web': 'websuche',
  'i:research': 'websuche',
  't:web_search': 'websuche',
  't:research': 'websuche',
  'i:search': 'parteiwissen',
  'i:examples': 'parteiwissen',
  't:gruenerator_search': 'parteiwissen',
  't:gruenerator_examples_search': 'parteiwissen',
  't:gruenerator_pressemitteilung_examples': 'parteiwissen',
  't:notebook_quellen': 'parteiwissen',
  'i:bundestag': 'parlament',
  'i:abgeordnetenwatch': 'parlament',
  'i:abgeordnetenhaus': 'parlament',
  'i:antragsgruen': 'parlament',
  't:bundestag': 'parlament',
  't:bundestag_reden': 'parlament',
  't:landtag': 'parlament',
  't:nationalrat': 'parlament',
  't:antragsgruen': 'parlament',
  't:antragsgruen_lesen': 'parlament',
  't:antragsgruen_auswerten': 'parlament',
  'i:scrape_url': 'webseite',
  't:scrape_url': 'webseite',
  't:website_erkunden': 'webseite',
  'i:save_as_doc': 'dokument',
  'i:modify_doc': 'dokument',
  'i:edit_current_doc': 'dokument',
  'i:create_pdf': 'dokument',
  'i:create_explainable': 'dokument',
  't:edit_document': 'dokument',
  't:edit_document_text': 'dokument',
  't:create_document': 'dokument',
  't:create_pdf': 'dokument',
  'i:create_presentation': 'praesentation',
  't:create_presentation': 'praesentation',
  'i:create_sheet': 'tabelle',
  'i:edit_sheet': 'tabelle',
  't:create_sheet': 'tabelle',
  't:tabelle_auswerten': 'tabelle',
  'i:summary': 'zusammenfassung',
  't:summarize': 'zusammenfassung',
  'i:compute': 'rechnen',
  't:rechnen': 'rechnen',
};

/** The kinds one answer counts for, each once. */
export function chatToolsOf(keys: readonly string[]): WrappedChatTool[] {
  const tools = new Set<WrappedChatTool>();
  for (const key of keys) {
    const tool = CHAT_TOOL_KEYS[key];
    if (tool) tools.add(tool);
  }
  return [...tools];
}

export const isChatFormat = (source: string): boolean => source.startsWith('t:');

// $1/$2: the edition window as Europe/Berlin days ($2 exclusive).
const PLATFORM_SQL = `
  WITH w AS (
    SELECT ($1::date::timestamp AT TIME ZONE 'Europe/Berlin') AS lo,
           ($2::date::timestamp AT TIME ZONE 'Europe/Berlin') AS hi
  )
  SELECT ev.owner::text AS owner,
         to_char(ev.ts AT TIME ZONE 'Europe/Berlin', 'YYYY-MM') AS month,
         ev.source,
         count(*)::int AS n
    FROM (
      SELECT t.user_id AS owner, m.created_at AS ts,
             't:' || coalesce(t.thread_type, 'chat') AS source
        FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id, w
       WHERE m.role = 'user' AND m.created_at >= w.lo AND m.created_at < w.hi
         AND NOT chat_message_is_copied(t.created_via, t.created_at, m.created_at)
      UNION ALL
      SELECT g.user_id, g.created_at, 'g:' || coalesce(g.generation_type, 'unbekannt')
        FROM generation_logs g, w
       WHERE g.created_at >= w.lo AND g.created_at < w.hi
    ) ev
   GROUP BY 1, 2, 3
`;

// $1: the person; $2/$3: the edition window as Europe/Berlin days ($3 exclusive).
const USER_SQL = `
  WITH w AS (
    SELECT ($2::date::timestamp AT TIME ZONE 'Europe/Berlin') AS lo,
           ($3::date::timestamp AT TIME ZONE 'Europe/Berlin') AS hi
  )
  SELECT to_char(ev.ts AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS day,
         extract(hour FROM ev.ts AT TIME ZONE 'Europe/Berlin')::int AS hour,
         ev.source,
         count(*)::int AS n
    FROM (
      SELECT m.created_at AS ts, 't:' || coalesce(t.thread_type, 'chat') AS source
        FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id, w
       WHERE t.user_id = $1 AND m.role = 'user'
         AND m.created_at >= w.lo AND m.created_at < w.hi
         AND NOT chat_message_is_copied(t.created_via, t.created_at, m.created_at)
      UNION ALL
      SELECT g.created_at, 'g:' || coalesce(g.generation_type, 'unbekannt')
        FROM generation_logs g, w
       WHERE g.user_id = $1 AND g.created_at >= w.lo AND g.created_at < w.hi
    ) ev
   GROUP BY 1, 2, 3
`;

// What the chat did per answer: the stored intent and the names of the tools
// it called, as one sorted key set per answer, counted per set. Older rows may
// hold a non-object in tool_results; ->> then yields NULL and the set is empty.
// $1/$2: the edition window as Europe/Berlin days ($2 exclusive).
const PLATFORM_TOOLS_SQL = `
  WITH w AS (
    SELECT ($1::date::timestamp AT TIME ZONE 'Europe/Berlin') AS lo,
           ($2::date::timestamp AT TIME ZONE 'Europe/Berlin') AS hi
  )
  SELECT t.user_id::text AS owner, k.keys, count(*)::int AS n
    FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id, w,
         LATERAL (
           SELECT array_agg(DISTINCT s.key ORDER BY s.key) AS keys
             FROM (
               SELECT 'i:' || (m.tool_results->>'intent') AS key
                WHERE m.tool_results->>'intent' IS NOT NULL
               UNION ALL
               SELECT 't:' || (tc->>'toolName')
                 FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(m.tool_results->'toolCalls') = 'array'
                             THEN m.tool_results->'toolCalls' ELSE '[]'::jsonb END) tc
                WHERE tc->>'toolName' IS NOT NULL
             ) s
         ) k
   WHERE m.role = 'assistant' AND m.created_at >= w.lo AND m.created_at < w.hi
     AND NOT chat_message_is_copied(t.created_via, t.created_at, m.created_at)
     AND k.keys IS NOT NULL
   GROUP BY 1, 2
`;

// $1: the person; $2/$3: the edition window as Europe/Berlin days ($3 exclusive).
const USER_TOOLS_SQL = `
  WITH w AS (
    SELECT ($2::date::timestamp AT TIME ZONE 'Europe/Berlin') AS lo,
           ($3::date::timestamp AT TIME ZONE 'Europe/Berlin') AS hi
  )
  SELECT k.keys, count(*)::int AS n
    FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id, w,
         LATERAL (
           SELECT array_agg(DISTINCT s.key ORDER BY s.key) AS keys
             FROM (
               SELECT 'i:' || (m.tool_results->>'intent') AS key
                WHERE m.tool_results->>'intent' IS NOT NULL
               UNION ALL
               SELECT 't:' || (tc->>'toolName')
                 FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(m.tool_results->'toolCalls') = 'array'
                             THEN m.tool_results->'toolCalls' ELSE '[]'::jsonb END) tc
                WHERE tc->>'toolName' IS NOT NULL
             ) s
         ) k
   WHERE t.user_id = $1 AND m.role = 'assistant'
     AND m.created_at >= w.lo AND m.created_at < w.hi
     AND NOT chat_message_is_copied(t.created_via, t.created_at, m.created_at)
     AND k.keys IS NOT NULL
   GROUP BY 1
`;

const MEMBER_SINCE_SQL = `
  SELECT to_char(least(
           (SELECT created_at FROM profiles WHERE id = $1),
           (SELECT min(created_at) FROM generation_logs WHERE user_id = $1)
         ) AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS since
`;

export interface PlatformYearRow {
  owner: string | null;
  month: string;
  source: string;
  n: number;
}

export interface UserYearRow {
  day: string;
  hour: number;
  source: string;
  n: number;
}

export interface ChatToolRow {
  owner: string | null;
  keys: string[];
  n: number;
}

export async function loadPlatformToolRows(): Promise<ChatToolRow[]> {
  return (await getPostgresInstance().query(PLATFORM_TOOLS_SQL, [
    WRAPPED_EDITION.from,
    WRAPPED_EDITION.to,
  ])) as ChatToolRow[];
}

export async function loadUserToolRows(userId: string): Promise<ChatToolRow[]> {
  const rows = (await getPostgresInstance().query(USER_TOOLS_SQL, [
    userId,
    WRAPPED_EDITION.from,
    WRAPPED_EDITION.to,
  ])) as Array<{ keys: string[]; n: number }>;
  return rows.map((row) => ({ owner: null, keys: row.keys, n: row.n }));
}

export async function loadPlatformYearRows(): Promise<PlatformYearRow[]> {
  return (await getPostgresInstance().query(PLATFORM_SQL, [
    WRAPPED_EDITION.from,
    WRAPPED_EDITION.to,
  ])) as PlatformYearRow[];
}

export async function loadUserYearRows(userId: string): Promise<UserYearRow[]> {
  return (await getPostgresInstance().query(USER_SQL, [
    userId,
    WRAPPED_EDITION.from,
    WRAPPED_EDITION.to,
  ])) as UserYearRow[];
}

export async function loadMemberSince(userId: string): Promise<string | null> {
  const rows = (await getPostgresInstance().query(MEMBER_SINCE_SQL, [userId])) as Array<{
    since: string | null;
  }>;
  return rows[0]?.since ?? null;
}
