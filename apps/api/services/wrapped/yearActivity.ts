/**
 * Requests over the whole edition, for the platform story and "Dein Jahr".
 *
 * `user_usage_daily` only starts in August, so a request is counted from
 * what was stored anyway: a message a person wrote in the chat (`role =
 * 'user'`, attributed to the thread owner, the only `user_id` with an index
 * path) and a row in `generation_logs`, which the text generators wrote until
 * June 2026. Chat and generators never wrote both for one request.
 *
 * Every statement reads trashed threads ON PURPOSE — a message sent in a
 * thread that is now in the Papierkorb was still sent — and returns counts,
 * never content. The file is allowlisted in services/trash/trashReaders.vitest.ts.
 */
import { WRAPPED_EDITION, type WrappedFormat } from '@gruenerator/contracts';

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
      UNION ALL
      SELECT g.created_at, 'g:' || coalesce(g.generation_type, 'unbekannt')
        FROM generation_logs g, w
       WHERE g.user_id = $1 AND g.created_at >= w.lo AND g.created_at < w.hi
    ) ev
   GROUP BY 1, 2, 3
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
